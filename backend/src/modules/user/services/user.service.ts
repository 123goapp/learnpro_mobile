import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { API_MESSAGE } from '../../../common/constants/api-message.constant';
import { buildPagination } from '../../../common/utils/pagination.util';
import { CacheService } from '../../../common/cache/cache.service';
import { CacheKeyRegistry } from '../../../common/cache/cache-key.registry';
import { CacheTtlRegistry } from '../../../common/cache/cache-ttl.registry';
import { CacheInvalidationService } from '../../../common/cache/cache-invalidation.service';
import { User } from '../entities/user.entity';
import { PaymentStatus } from '../../../common/enums/payment-status.enum';
import {
  computeFreeDailyLimit,
  freeDailyRemainingSeconds,
} from '../utils/free-daily-limit.util';
import { CreateUserDto } from '../dtos/create-user.dto';
import { UpdateBalanceDto } from '../dtos/update-balance.dto';
import { UpdateUserDto } from '../dtos/update-user.dto';
import { QueryUserDto } from '../dtos/query-user.dto';
import { USER_MESSAGE } from '../const/user.const';
import { Profile } from '../../profile/entities/profile.entity';
import { Survey } from '../../survey/entities/survey.entity';
import { Feedback } from '../../feedback/entities/feedback.entity';
import { Report } from '../../report/entities/report.entity';
import { Session } from '../../session/entities/session.entity';
import { UserCharacterOwnership } from '../../character/entities/user-character-ownership.entity';
import { Character } from '../../character/entities/character.entity';
import { UserStreak } from '@modules/streak/entities/user-streak.entity';
import { UpdateTimeDto } from '../dtos/update-time.dto';
import { CoinService } from '@modules/coin/services/coin.service';
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class UserService {
  private readonly s3: S3Client;
  private readonly bucket: string;

  constructor(
    @InjectRepository(User) private readonly userRepository: Repository<User>,
    @InjectRepository(Profile) private readonly profileRepository: Repository<Profile>,
    @InjectRepository(Survey) private readonly surveyRepository: Repository<Survey>,
    @InjectRepository(Feedback) private readonly feedbackRepository: Repository<Feedback>,
    @InjectRepository(Report) private readonly reportRepository: Repository<Report>,
    @InjectRepository(Session) private readonly sessionRepository: Repository<Session>,
    @InjectRepository(UserCharacterOwnership)
    private readonly ownershipRepository: Repository<UserCharacterOwnership>,
    @InjectRepository(Character)
    private readonly characterRepository: Repository<Character>,
    @InjectRepository(UserStreak)
    private readonly streakRepository: Repository<UserStreak>,
    private readonly cacheService: CacheService,
    private readonly cacheInvalidation: CacheInvalidationService,
    private readonly coinService: CoinService,
    private logger: WinstonLoggerService,
    private configService: ConfigService,
  ) {
    this.bucket = this.configService.get<string>('R2_BUCKET_NAME');
    this.s3 = new S3Client({
      region: this.configService.get<string>('R2_REGION'),
      endpoint: this.configService.get<string>('R2_ENDPOINT'),
      credentials: {
        accessKeyId: this.configService.get<string>('R2_ACCESS_KEY'),
        secretAccessKey: this.configService.get<string>('R2_SECRET_KEY'),
      },
    });
  }

  async create(payload: CreateUserDto) {
    if (payload.email) {
      const existing = await this.userRepository.findOne({ where: { email: payload.email } });
      if (existing) {
        throw new BadRequestException('Email already exists');
      }
    }

    const user = this.userRepository.create({
      email: payload.email ?? null,
      passwordHash: payload.passwordHash ?? null,
      lastLoginAt: payload.lastLoginAt ? new Date(payload.lastLoginAt) : null,
    });

    const saved = await this.userRepository.save(user);
    const data = await this.userRepository.findOne({ where: { id: saved.id } });

    // pre-create streak row for faster coin/streak operations
    const existingStreak = await this.streakRepository.findOne({ where: { userId: saved.id } });
    if (!existingStreak) {
      await this.streakRepository.save(
        this.streakRepository.create({
          userId: saved.id,
          streakDays: 0,
          longestStreak: 0,
          streakFreezeRemaining: 0,
          lastSessionDate: null,
          coinBalance: Number(user.balance ?? 0),
        }),
      );
    }

    await this.cacheInvalidation.invalidateUserAggregates(saved.id);

    return {
      success: true,
      message: USER_MESSAGE.CREATE_SUCCESS,
      data,
    };
  }

  async findAll(query: QueryUserDto) {
    const cacheKey = CacheKeyRegistry.userList(query);
    const data = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.userList(),
      async () => {
        const qb = this.userRepository.createQueryBuilder('user');

        if (query.email) {
          qb.andWhere('user.email ILIKE :email', { email: `%${query.email}%` });
        }

        if (query.search) {
          qb.andWhere('user.email ILIKE :search', { search: `%${query.search}%` });
        }

        return buildPagination(qb, query);
      },
    );

    return {
      success: true,
      message: API_MESSAGE.FETCH_SUCCESS,
      data,
    };
  }

  async findOne(id: string) {
    const cacheKey = CacheKeyRegistry.userDetail(id);
    const user = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.userDetail(),
      async () => {
        const entity = await this.userRepository.findOne({ where: { id } });
        if (!entity) {
          throw new NotFoundException(USER_MESSAGE.NOT_FOUND);
        }
        return entity;
      },
    );

    // Premium-trial (additive): cờ tiện dụng cho FE quyết định popup "hết trial".
    // Raw fields premiumTrialActive/premiumTrialUsed cũng có sẵn trong `data`.
    const premiumTrial = {
      // Đang được premium: PAID, hoặc đang cửa sổ trial CHƯA tiêu.
      active:
        user.paymentStatus === PaymentStatus.PAID ||
        (user.premiumTrialActive === true && user.premiumTrialUsed !== true),
      // Đã tiêu trial (xong phiên AI đầu) & là FREE → FE bật popup "hết trial".
      downgraded:
        user.paymentStatus === PaymentStatus.FREE && user.premiumTrialUsed === true,
    };

    return {
      success: true,
      message: USER_MESSAGE.FETCH_SUCCESS,
      data: { ...user, premiumTrial },
    };
  }

  /**
   * Trạng thái premium-trial gọn để gắn kèm response token-livekit (FE đã await
   * token để vào bài → không cần API riêng → không khựng chuyển màn). FE dùng
   * `downgraded` để bật popup overlay.
   */
  async getPremiumTrialState(
    userId: string,
  ): Promise<{ active: boolean; downgraded: boolean }> {
    const u = await this.userRepository.findOne({
      where: { id: userId },
      select: ['id', 'paymentStatus', 'premiumTrialActive', 'premiumTrialUsed'],
    });
    if (!u) return { active: false, downgraded: false };
    return {
      active:
        u.paymentStatus === PaymentStatus.PAID ||
        (u.premiumTrialActive === true && u.premiumTrialUsed !== true),
      downgraded:
        u.paymentStatus === PaymentStatus.FREE && u.premiumTrialUsed === true,
    };
  }

  // Trạng thái free-daily ở READ-TIME (token-livekit / profile) cho FE chặn vào
  // + popup. Áp lazy-reset NGAY lúc đọc: nếu serverNow >= freeDailyResetAt thì
  // coi như đã sang ngày mới → KHÔNG limited (dù cột limited cũ còn true, vì chưa
  // có updateTime nào ghi lại). PAID / đang trial active chưa tiêu → không áp.
  async getFreeDailyLimitState(userId: string): Promise<{
    limited: boolean;
    limitedAt: Date | null;
    usedSeconds: number;
    limitSeconds: number;
    remainingSeconds: number;
    resetAt: Date | null;
  }> {
    const limitSeconds = Number(process.env.FREE_DAILY_LIMIT_SECONDS ?? 300);
    const notLimited = {
      limited: false,
      limitedAt: null,
      usedSeconds: 0,
      limitSeconds,
      remainingSeconds: limitSeconds,
      resetAt: null,
    };
    const u = await this.userRepository.findOne({
      where: { id: userId },
      select: [
        'id',
        'paymentStatus',
        'premiumTrialActive',
        'premiumTrialUsed',
        'freeDailyUsedSeconds',
        'freeDailyResetAt',
        'freeDailyLimited',
        'freeDailyLimitedAt',
      ],
    });
    if (!u) return notLimited;

    // Free-daily 5'/NGÀY áp cho MỌI user FREE — ĐỘC LẬP với premium trial (trial chỉ
    // mở quyền dùng tutor PREMIUM, KHÔNG miễn quota AI/ngày). Chỉ PAID mới miễn.
    // (2026-06-24: trước đây trial bypass free-daily → countdown reset trong lúc trial;
    //  sửa theo logic chốt: trial 10' tutor + free-daily 5'/ngày hoàn toàn độc lập.)
    if (u.paymentStatus === PaymentStatus.PAID) return notLimited;

    // Lazy-reset lúc đọc: đã qua mốc resetAt (giờ server) → ngày mới → reset.
    const now = new Date();
    if (!u.freeDailyResetAt || now.getTime() >= new Date(u.freeDailyResetAt).getTime()) {
      return notLimited;
    }

    const usedSeconds = Number(u.freeDailyUsedSeconds ?? 0);
    return {
      limited: Boolean(u.freeDailyLimited),
      limitedAt: u.freeDailyLimitedAt ?? null,
      usedSeconds,
      limitSeconds,
      remainingSeconds: freeDailyRemainingSeconds({ usedSeconds }, limitSeconds),
      resetAt: u.freeDailyResetAt ?? null,
    };
  }

  async update(id: string, payload: UpdateUserDto) {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException(USER_MESSAGE.NOT_FOUND);
    }

    if (payload.email && payload.email !== user.email) {
      const existing = await this.userRepository.findOne({ where: { email: payload.email } });
      if (existing) {
        throw new BadRequestException('Email already exists');
      }
    }

    Object.assign(user, {
      email: payload.email ?? user.email,
      passwordHash: payload.passwordHash ?? user.passwordHash,
      lastLoginAt: payload.lastLoginAt ? new Date(payload.lastLoginAt) : user.lastLoginAt,
    });

    await this.userRepository.save(user);
    const data = await this.userRepository.findOne({ where: { id } });

    await this.cacheInvalidation.invalidateUserAggregates(id);

    return {
      success: true,
      message: USER_MESSAGE.UPDATE_SUCCESS,
      data,
    };
  }

  /**
   * Flip cờ `users.is_new` (FE gọi PATCH /users/user/isnew/:userId sau khi user
   * vào app lần đầu → isNew=false). Trước đây thiếu endpoint này → is_new kẹt =
   * true vĩnh viễn (auth.service chỉ đọc, không bao giờ tắt) → user luôn bị coi
   * là "mới". Khớp contract iOS: trả data { id, isNew }. 2026-06-15.
   */
  async updateIsNew(id: string, isNew: boolean) {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException(USER_MESSAGE.NOT_FOUND);
    }
    user.isNew = isNew;
    await this.userRepository.save(user);
    await this.cacheInvalidation.invalidateUserAggregates(id);

    return {
      success: true,
      message: USER_MESSAGE.UPDATE_SUCCESS,
      data: { id: user.id, isNew: user.isNew },
    };
  }

  async updateAvatar(userId: string, file: Express.Multer.File): Promise<{ avatarUrl: string }> {
    // Validate file trước khi làm gì
    if (!file) throw new BadRequestException('No file provided');

    const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException('Invalid file type. Only JPEG, PNG, WebP allowed');
    }

    const MAX_SIZE = 5 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      throw new BadRequestException('File size exceeds 5MB limit');
    }

    const ext = file.mimetype.split('/')[1]; // jpeg | png | webp
    const key = `avatars/learn-pro/${userId}.${ext}`;

    const uploadParams = {
      Bucket: this.bucket,
      Key: key,
      Body: file.buffer,
      ContentType: file.mimetype,
      CacheControl: 'public, max-age=31536000, immutable',
      Metadata: {
        userId,
        uploadedAt: new Date().toISOString(),
      },
    };

    try {
      // Upload lên Cloudflare R2
      await this.s3.send(new PutObjectCommand(uploadParams));
    } catch (uploadError) {
      this.logger.error(`Failed to upload avatar for user ${userId}`, uploadError.toString());
      throw new InternalServerErrorException('Failed to upload avatar');
    }

    // Public URL: DNS_RECORD_NAME là CUSTOM DOMAIN ĐẦY ĐỦ đã bind vào bucket R2
    // (vd `ai-learn-pro-r2.linaoi.com`) → object phục vụ tại
    // `https://{DNS_RECORD_NAME}/{key}`. (Trước ghép `{bucket}.{DNS}` → sai khi
    // DNS_RECORD_NAME đã là host đầy đủ; verify 2026-06-11: scheme {bucket}.{DNS}
    // không resolve, scheme {DNS} trả 200.) ⚠️ PROD .env phải đặt DNS_RECORD_NAME
    // = custom domain đầy đủ của bucket PROD.
    const avatarUrl = `https://${this.configService.get<string>('DNS_RECORD_NAME')}/${key}`;

    // Update DB — chỉ update field cần thiết, không load toàn bộ entity
    try {
      await this.userRepository.update({ id: userId }, { avatarUrl });
    } catch (dbError) {
      // Upload đã thành công → rollback S3 để tránh orphan file
      this.logger.error(`DB update failed for user ${userId}, rolling back S3`, dbError.toString());
      try {
        await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
      } catch (rollbackError) {
        // Log để manual cleanup sau, không throw tiếp
        this.logger.error(`S3 rollback failed for key ${key}`, rollbackError.toString());
      }
      throw new InternalServerErrorException('Failed to update avatar');
    }

    return { avatarUrl };
  }

  async updateTime(id: string, payload: UpdateTimeDto) {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException(USER_MESSAGE.NOT_FOUND);
    }

    const delta = Number(payload.time);
    if (!Number.isFinite(delta)) {
      throw new BadRequestException('Invalid balance delta');
    }

    const current = Number(user.time ?? 0);
    if (!Number.isFinite(current)) {
      throw new BadRequestException('Invalid current balance');
    }
    const next = current + delta;
    user.time = next;

    // Premium trial theo THỜI LƯỢNG học: trong lúc đang trial (FREE + active +
    // chưa tiêu), cộng dồn delta vào premiumTrialUsedSeconds; đủ ngưỡng
    // (PREMIUM_TRIAL_SECONDS, mặc định 1200s = 20') → tiêu trial (used=true).
    if (
      user.paymentStatus === PaymentStatus.FREE &&
      user.premiumTrialActive === true &&
      user.premiumTrialUsed !== true &&
      delta > 0
    ) {
      const limit = Number(process.env.PREMIUM_TRIAL_SECONDS ?? 1200);
      const usedSec = Number(user.premiumTrialUsedSeconds ?? 0) + delta;
      user.premiumTrialUsedSeconds = usedSec;
      if (usedSec >= limit) {
        user.premiumTrialUsed = true;
        // Bug 2026-06-11: revert NGAY về character FREE khi hết trial. Trước đây
        // chỉ revert ở login (applyPremiumTrialOnAppOpen) → user còn ở app vẫn
        // dùng character PREMIUM tới khi đăng nhập lại. Giờ ngay khi tiêu hết:
        // tắt active + nếu đang chọn character PREMIUM thì đổi về FREE mặc định
        // (cũ nhất). Read-time (Home/getPremiumTrialState + login) vẫn là backstop.
        user.premiumTrialActive = false;
        if (user.selectedCharacterId) {
          const sel = await this.userRepository.manager.query(
            `SELECT unlock_type FROM characters WHERE id = $1 LIMIT 1`,
            [user.selectedCharacterId],
          );
          if (sel?.[0]?.unlock_type === 'PREMIUM') {
            const free = await this.userRepository.manager.query(
              `SELECT id FROM characters WHERE unlock_type = 'FREE' ORDER BY created_at ASC LIMIT 1`,
            );
            if (free?.[0]?.id) user.selectedCharacterId = free[0].id;
          }
        }
      }
    }

    // Giới hạn FREE 5'/NGÀY — ĐỘC LẬP với premium trial: cộng `free_daily_used` cho
    // MỌI user FREE (KỂ CẢ đang trial). Cùng `delta` usage ở trên cũng cộng vào
    // premiumTrialUsedSeconds → 2 counter chạy SONG SONG, độc lập. Trial chỉ mở quyền
    // tutor PREMIUM, KHÔNG miễn quota AI/ngày. Reset theo mốc tuyệt đối
    // freeDailyResetAt + GIỜ SERVER → chống hack đổi ngày/tz device.
    // (2026-06-24: bỏ "&& !inActiveTrial" — trước đây trial tạm dừng free-daily → SAI.)
    const isEffectivelyFree = user.paymentStatus === PaymentStatus.FREE;
    if (isEffectivelyFree) {
      const limitSeconds = Number(process.env.FREE_DAILY_LIMIT_SECONDS ?? 300);
      const nextFree = computeFreeDailyLimit({
        now: new Date(),
        timeZone: user.timeZone,
        deltaSeconds: delta,
        limitSeconds,
        usedSeconds: Number(user.freeDailyUsedSeconds ?? 0),
        resetAt: user.freeDailyResetAt ?? null,
        limited: Boolean(user.freeDailyLimited),
        limitedAt: user.freeDailyLimitedAt ?? null,
      });
      user.freeDailyUsedSeconds = nextFree.usedSeconds;
      user.freeDailyResetAt = nextFree.resetAt;
      user.freeDailyLimited = nextFree.limited;
      user.freeDailyLimitedAt = nextFree.limitedAt;
    }

    await this.userRepository.save(user);
    const data = await this.userRepository.findOne({ where: { id } });

    await this.cacheInvalidation.invalidateUserAggregates(id);
    // Trạng thái free-daily để FE/agent đọc + chặn dùng AI khi hết quota. Dùng
    // getFreeDailyLimitState (KHÔNG build từ `data` thô) để nhất quán override
    // PAID/trial/lazy-reset với 3 token endpoint + profile (2026-06-20): user vừa
    // upgrade PAID / qua mốc reset KHÔNG còn thấy limited=true cũ trong response.
    const freeDailyLimit = await this.getFreeDailyLimitState(id);
    return {
      success: true,
      message: USER_MESSAGE.UPDATE_SUCCESS,
      data,
      freeDailyLimit,
    };
  }

  async updateBalance(id: string, payload: UpdateBalanceDto) {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException(USER_MESSAGE.NOT_FOUND);
    }

    const delta = Number(payload.amount);
    if (!Number.isFinite(delta)) {
      throw new BadRequestException('Invalid balance delta');
    }

    const current = Number(user.balance ?? 0);
    if (!Number.isFinite(current)) {
      throw new BadRequestException('Invalid current balance');
    }

    // ✅ Không cho phép balance âm
    const next = current + delta;
    if (next < 0) {
      throw new BadRequestException('Insufficient coin balance');
    }

    // ✅ Cập nhật balance user
    user.balance = next.toFixed(2);
    await this.userRepository.save(user);

    // ✅ Ghi coin transaction history
    await this.coinService.recordTransaction({
      userId: id,
      amount: delta,
      source: payload.source,
    });

    // ✅ Sync streak coinBalance
    const streak = await this.streakRepository.findOne({ where: { userId: id } });
    if (streak) {
      streak.coinBalance = next;
      await this.streakRepository.save(streak);
    }

    await this.cacheInvalidation.invalidateUserAggregates(id);

    const data = await this.userRepository.findOne({ where: { id } });

    return {
      success: true,
      message: USER_MESSAGE.UPDATE_SUCCESS,
      data,
    };
  }

  async remove(id: string) {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException(USER_MESSAGE.NOT_FOUND);
    }

    await this.userRepository.softRemove(user);

    await this.cacheInvalidation.invalidateUserAggregates(id);

    return {
      success: true,
      message: USER_MESSAGE.DELETE_SUCCESS,
      data: { id },
    };
  }

  async hardDelete(id: string) {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      this.logger.log(`[hardDelete] user-not-found-skip userId=${id}`);
      return {
        success: true,
        message: 'User already deleted',
        data: { id },
      };
    }

    const queryRunner = this.userRepository.manager.connection.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      await queryRunner.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `user-hard-delete:${id}`,
      ]);

      const metadatas = queryRunner.connection.entityMetadatas;
      let toDelete = metadatas.filter(
        (meta) =>
          meta.tableName !== 'users' &&
          meta.columns.some(
            (col) => col.propertyName === 'userId' || col.databaseName === 'user_id',
          ),
      );

      this.logger.log(
        `[hardDelete] start userId=${id} tables=${toDelete.map((m) => m.tableName).join(',')}`,
      );

      await queryRunner.query(
        `DELETE FROM roleplay_task WHERE "roleplayId" IN (SELECT id FROM roleplay WHERE "userId" = $1)`,
        [id],
      );
      this.logger.log(`[hardDelete] deleted table=roleplay_task by-roleplay-userId=${id}`);

      // support_message_attachments.message_id → support_messages (FK NO ACTION,
      // KHÔNG cascade) → phải xoá TRƯỚC support_messages, nếu không DELETE messages
      // ném 23503 → cả hardDelete rollback → "Xóa tài khoản" 500. Bảng này KHÔNG có
      // cột userId/user_id nên vòng lặp metadata bỏ qua → cần xoá tường minh ở đây.
      await queryRunner.query(
        `DELETE FROM support_message_attachments WHERE message_id IN (
           SELECT m.id FROM support_messages m
           JOIN support_conversations c ON c.id = m.conversation_id
           WHERE c.user_id = $1
         )`,
        [id],
      );
      this.logger.log(`[hardDelete] deleted table=support_message_attachments by-support_conversations-user_id=${id}`);

      await queryRunner.query(
        `DELETE FROM support_messages WHERE conversation_id IN (SELECT id FROM support_conversations WHERE user_id = $1)`,
        [id],
      );
      this.logger.log(`[hardDelete] deleted table=support_messages by-support_conversations-user_id=${id}`);

      await queryRunner.query(`DELETE FROM support_conversations WHERE user_id = $1`, [id]);
      this.logger.log(`[hardDelete] deleted table=support_conversations by-user_id=${id}`);

      let attempts = 0;
      while (toDelete.length > 0 && attempts < 10) {
        const nextBatch = [];
        this.logger.log(`[hardDelete] pass=${attempts + 1} pending=${toDelete.length}`);
        for (const meta of toDelete) {
          const savepoint = `sp_hard_delete_${attempts}_${meta.tableName.replace(/[^a-zA-Z0-9_]/g, '_')}`;
          await queryRunner.query(`SAVEPOINT ${savepoint}`);
          try {
            const column = meta.columns.find(
              (col) => col.propertyName === 'userId' || col.databaseName === 'user_id',
            );
            const propName = column?.propertyName || 'userId';
            const result = await queryRunner.manager.delete(meta.target, { [propName]: id });
            await queryRunner.query(`RELEASE SAVEPOINT ${savepoint}`);
            this.logger.log(
              `[hardDelete] deleted table=${meta.tableName} affected=${result.affected ?? 0}`,
            );
          } catch (err: any) {
            await queryRunner.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
            await queryRunner.query(`RELEASE SAVEPOINT ${savepoint}`);
            if (err.code === '23503') {
              this.logger.warn(
                `[hardDelete] fk-block table=${meta.tableName} code=${err.code} detail=${err.detail ?? ''}`,
              );
              nextBatch.push(meta);
            } else {
              this.logger.error(
                `[hardDelete] table-delete-failed table=${meta.tableName} code=${err.code ?? 'unknown'} msg=${err.message}`,
                err.stack ?? err.toString(),
              );
              throw err;
            }
          }
        }
        if (nextBatch.length === toDelete.length) {
          this.logger.error(
            `[hardDelete] unresolved-fk userId=${id} tables=${nextBatch
              .map((m) => m.tableName)
              .join(',')}`,
            'UserService.hardDelete unresolved fk',
          );
          throw new InternalServerErrorException(
            'Cannot resolve foreign key constraints while deleting user data',
          );
        }
        toDelete = nextBatch;
        attempts++;
      }

      const userDeleteResult = await queryRunner.manager.delete(User, { id });
      this.logger.log(
        `[hardDelete] user-row-deleted userId=${id} affected=${userDeleteResult.affected ?? 0}`,
      );

      await queryRunner.commitTransaction();
      this.logger.log(`[hardDelete] transaction-committed userId=${id}`);
      await this.invalidateAllUserCaches(id);

      if (user.avatarUrl) {
        try {
          const urlObj = new URL(user.avatarUrl);
          const key = urlObj.pathname.substring(1);
          await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
          this.logger.log(`[hardDelete] s3-avatar-deleted userId=${id} key=${key}`);
        } catch (s3Error: any) {
          this.logger.error(`Failed to delete S3 avatar for user ${id}`, s3Error.toString());
        }
      }

      return {
        success: true,
        message: 'All user data deleted successfully',
        data: { id },
      };
    } catch (err: any) {
      await queryRunner.rollbackTransaction();
      this.logger.error(
        `[hardDelete] failed userId=${id} code=${err.code ?? 'unknown'} msg=${err.message}`,
        err.stack ?? err.toString(),
      );
      throw new InternalServerErrorException('Failed to hard delete user data');
    } finally {
      await queryRunner.release();
      this.logger.log(`[hardDelete] query-runner-released userId=${id}`);
    }
  }

  async deleteLearningProgress(id: string) {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException(USER_MESSAGE.NOT_FOUND);
    }

    const queryRunner = this.userRepository.manager.connection.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const learningEntities = [
        'EvaluationHistory',
        'EvaluationHistoryFolder',
        'LessonEvaluationSummary',
        'UserEvaluationSummary',
        'UserProgressHistory',
        'UserProgressLearningLessonHistory',
        'LessonHistorySummary',
        'ProgressSpeak',
        'SpeakWordHistory',
        'Speak',
        'ProgressRoleplayLivekit',
        'HistoryRoleplayLivekit',
        'ProgressFreetalk',
        'FreetalkHistory',
        'AnalysisHistory',
      ];

      const metadatas = queryRunner.connection.entityMetadatas;
      let toDelete = metadatas.filter(
        (meta) =>
          learningEntities.includes(meta.targetName) &&
          meta.columns.some(
            (col) => col.propertyName === 'userId' || col.databaseName === 'user_id',
          ),
      );

      let attempts = 0;
      while (toDelete.length > 0 && attempts < 10) {
        const nextBatch = [];
        for (const meta of toDelete) {
          try {
            const column = meta.columns.find(
              (col) => col.propertyName === 'userId' || col.databaseName === 'user_id',
            );
            const propName = column?.propertyName || 'userId';

            await queryRunner.manager.delete(meta.target, { [propName]: id });
          } catch (err: any) {
            if (err.code === '23503') {
              // PostgreSQL foreign key violation
              nextBatch.push(meta);
            } else {
              throw err;
            }
          }
        }
        if (nextBatch.length === toDelete.length) {
          this.logger.error(
            `Cannot resolve foreign key constraints deleting learning progress for user ${id}`,
            'UserService.deleteLearningProgress',
          );
          throw new InternalServerErrorException(
            'Cannot resolve foreign key constraints while deleting learning progress',
          );
        }
        toDelete = nextBatch;
        attempts++;
      }

      await queryRunner.commitTransaction();
      await this.invalidateAllUserCaches(id);

      return {
        success: true,
        message: 'User learning progress deleted successfully',
        data: { id },
      };
    } catch (err: any) {
      await queryRunner.rollbackTransaction();
      this.logger.error(`Failed to delete learning progress for user ${id}`, err.toString());
      throw new InternalServerErrorException('Failed to delete learning progress');
    } finally {
      await queryRunner.release();
    }
  }

  private async invalidateAllUserCaches(userId: string) {
    await Promise.all([
      this.cacheInvalidation.invalidateUserAggregates(userId),
      this.cacheInvalidation.invalidateLessonHistory(userId),
      this.cacheInvalidation.invalidateLearning(userId),
      this.cacheInvalidation.invalidateSpeakOverview(userId),
      this.cacheInvalidation.invalidateProgressEvaluation(userId),
      this.cacheInvalidation.invalidateLessonResultsByUser(userId),
      this.cacheInvalidation.invalidateAnalysisHistory(userId),
      this.cacheInvalidation.invalidateFreetalk(userId),
      this.cacheInvalidation.invalidateRoleplayCustom(userId),
    ]);
  }

  async findProfile(id: string) {
    const cacheKey = CacheKeyRegistry.userProfile(id);
    const profile = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.profile(),
      async () => {
        const entity = await this.profileRepository.findOne({ where: { userId: id } });
        if (!entity) {
          throw new NotFoundException('Profile not found');
        }
        const user = await this.userRepository.findOne({
          where: { id },
          select: ['id', 'balance', 'paymentStatus'],
        });
        return {
          ...entity,
          balance: user?.balance ?? '0.00',
          paymentStatus: user?.paymentStatus ?? null,
        };
      },
    );
    return {
      success: true,
      message: API_MESSAGE.FETCH_SUCCESS,
      data: profile,
    };
  }

  async findSurvey(id: string) {
    const data = await this.getCombinedProfileSurveyByUser(id);
    return {
      success: true,
      message: API_MESSAGE.FETCH_SUCCESS,
      data,
    };
  }

  async findOwnedCharacters(id: string) {
    const cacheKey = CacheKeyRegistry.userOwnedCharacters(id);
    const ownerships = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.userDetail(),
      async () =>
        this.ownershipRepository.find({
          where: { userId: id },
          relations: ['character'],
        }),
    );

    return {
      success: true,
      message: API_MESSAGE.FETCH_SUCCESS,
      data: ownerships,
    };
  }

  async findSelectedCharacter(id: string) {
    const data = await this.buildSelectedCharacterResponse(id);
    return {
      success: true,
      message: API_MESSAGE.FETCH_SUCCESS,
      data,
    };
  }

  async findFeedbacks(id: string) {
    const cacheKey = CacheKeyRegistry.userFeedbacks(id);
    const feedbacks = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.feedbackList(),
      async () => this.feedbackRepository.find({ where: { userId: id } }),
    );
    return {
      success: true,
      message: API_MESSAGE.FETCH_SUCCESS,
      data: feedbacks,
    };
  }

  async findReports(id: string) {
    const cacheKey = CacheKeyRegistry.userReports(id);
    const reports = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.reportList(),
      async () => this.reportRepository.find({ where: { userId: id } }),
    );
    return {
      success: true,
      message: API_MESSAGE.FETCH_SUCCESS,
      data: reports,
    };
  }

  async findSessions(id: string) {
    const cacheKey = CacheKeyRegistry.userSessions(id);
    const sessions = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.userSessions(),
      async () => this.sessionRepository.find({ where: { userId: id } }),
    );
    return {
      success: true,
      message: API_MESSAGE.FETCH_SUCCESS,
      data: sessions,
    };
  }

  async findMe(userId: string) {
    const cacheKey = CacheKeyRegistry.userDetail(userId);
    const user = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.userDetail(),
      async () => {
        const entity = await this.userRepository.findOne({
          where: { id: userId },
          relations: ['profile'],
        });
        if (!entity) {
          throw new NotFoundException(USER_MESSAGE.NOT_FOUND);
        }
        return entity;
      },
    );

    return {
      success: true,
      message: USER_MESSAGE.FETCH_SUCCESS,
      data: user,
    };
  }

  async buildSelectedCharacterResponse(userId: string) {
    const cacheKey = CacheKeyRegistry.userSelectedCharacter(userId);
    return this.cacheService.remember(cacheKey, CacheTtlRegistry.characterDetail(), async () => {
      const user = await this.userRepository.findOne({ where: { id: userId } });
      if (!user || !user.selectedCharacterId) {
        throw new NotFoundException('Selected character not found');
      }

      const [selectedCharacter, profile] = await Promise.all([
        this.characterRepository.findOne({ where: { id: user.selectedCharacterId } }),
        this.profileRepository.findOne({ where: { userId } }),
      ]);

      if (!selectedCharacter) {
        throw new NotFoundException('Selected character not found');
      }

      return {
        selectedCharacter: {
          ...selectedCharacter,
          price: Math.round(Number(selectedCharacter.price)),
        },
        nativeLanguage: profile?.nativeLanguage ?? user.nativeLanguage ?? null,
      };
    });
  }

  async getCombinedProfileSurveyByUser(userId: string) {
    const cacheKey = CacheKeyRegistry.userSurvey(userId);
    return this.cacheService.remember(cacheKey, CacheTtlRegistry.survey(), async () => {
      const [profile, survey] = await Promise.all([
        this.profileRepository.findOne({ where: { userId } }),
        this.surveyRepository.findOne({ where: { userId } }),
      ]);

      if (!profile) {
        throw new NotFoundException('Profile not found');
      }

      if (!survey) {
        throw new NotFoundException('Survey not found');
      }

      return { profile, survey };
    });
  }
}
