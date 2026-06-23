import { HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { CacheInvalidationService } from '../../../common/cache/cache-invalidation.service';
import { CacheKeyRegistry } from '../../../common/cache/cache-key.registry';
import { CacheLockService } from '../../../common/cache/cache-lock.service';
import { CacheTtlRegistry } from '../../../common/cache/cache-ttl.registry';
import { CacheService } from '../../../common/cache/cache.service';
import { DeviceCategory } from '../../../common/enums/device-category.enum';
import { Provider } from '../../../common/enums/provider.enum';
import { FirebaseService } from '../../../firebase/firebase.service';
import { RedisService } from '../../../redis/redis.service';
import { Device } from '../../device/entities/device.entity';
import { CoinService } from '../../coin/services/coin.service';
import { User } from '../../user/entities/user.entity';
import { PaymentStatus } from '../../../common/enums/payment-status.enum';
import { AUTH_ERROR, AUTH_MESSAGE, SESSION_TTL_SECONDS } from '../const/auth.const';
import { LoginDeviceDto } from '../dtos/login-device.dto';
import { LoginSocialDto } from '../dtos/login-social.dto';
import { resolveTimeZoneInput } from 'src/common/utils/timezone.util';
import { RefreshTokenDto } from '../dtos/refresh-token.dto';
import { RefreshCache, RefreshTokenPayload, SessionCache } from '../interfaces/auth.interface';

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly redisService: RedisService,
    private readonly firebaseService: FirebaseService,
    @InjectRepository(Device) private readonly deviceRepository: Repository<Device>,
    @InjectRepository(User) private readonly userRepository: Repository<User>,
    private readonly cacheService: CacheService,
    private readonly cacheInvalidation: CacheInvalidationService,
    private readonly cacheLockService: CacheLockService,
    private readonly coinService: CoinService,
  ) {}

  private sessionKey(userId: string) {
    return `session:${userId}`;
  }

  private refreshKey(sessionId: string) {
    return `refresh:${sessionId}`;
  }

  private async signAccessToken(payload: {
    userId: string;
    sessionId: string;
    deviceCategory: DeviceCategory;
  }) {
    return this.jwtService.signAsync(
      {
        sub: payload.userId,
        sessionId: payload.sessionId,
        deviceCategory: payload.deviceCategory,
      },
      { expiresIn: '7d' },
    );
  }

  private async signRefreshToken(payload: RefreshTokenPayload) {
    return this.jwtService.signAsync(
      {
        sub: payload.sub,
        sessionId: payload.sessionId,
        deviceCategory: payload.deviceCategory,
        familyId: payload.familyId,
        version: payload.version,
      },
      { expiresIn: '30d' },
    );
  }

  private async issueTokens(
    userId: string,
    deviceId: string,
    deviceCategory: DeviceCategory,
    pushToken?: string,
  ) {
    const sessionId = uuidv4();
    const familyId = uuidv4();
    const version = 1;

    const sessionCache: SessionCache = { sessionId, deviceId, pushToken };

    const refreshCache: RefreshCache = {
      familyId,
      version,
      userId,
      deviceCategory,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.signAccessToken({ userId, sessionId, deviceCategory }),
      this.signRefreshToken({ sub: userId, sessionId, deviceCategory, familyId, version }),
      this.redisService.setCache(this.sessionKey(userId), sessionCache, SESSION_TTL_SECONDS),
      this.redisService.setCache(this.refreshKey(sessionId), refreshCache, SESSION_TTL_SECONDS),
    ]).then((results) => [results[0], results[1]]);

    return { accessToken, refreshToken, sessionId };
  }

  /**
   * 2026-06-23 — SINGLE-DEVICE (yêu cầu user): 1 thiết bị/lúc, máy ĐĂNG NHẬP TRƯỚC giữ session.
   * Login máy MỚI (deviceId KHÁC) khi đã có session active → throw ACCOUNT_IN_USE (405) → FE hiện
   * `SessionConflictPopup` "Only one active session is allowed" + CHẶN (KHÔNG force-login/takeover —
   * user chốt). Muốn dùng máy mới: ĐĂNG XUẤT máy cũ trước (⚠️ FE logout PHẢI gọi `POST /auth/logout`
   * để xoá session BE — hiện FE chỉ Firebase/Google signOut + clear local → handoff FE).
   * KHÔNG skip theo isNew → chặn STRICT kể cả user mới; cùng deviceId (re-login chính máy đó) vẫn qua.
   */
  private async assertSessionOwnerOrThrow(userId: string, deviceId: string) {
    const activeSession = await this.redisService.getCache<SessionCache>(this.sessionKey(userId));
    if (!activeSession?.sessionId) return; // chưa có session → cho login (máy đầu tiên)
    if (activeSession.deviceId !== deviceId) {
      throw new HttpException(AUTH_ERROR.ACCOUNT_IN_USE, HttpStatus.METHOD_NOT_ALLOWED);
    }
    // cùng deviceId (re-login chính máy đó) → qua; issueTokens cấp session mới đè session cũ.
  }

  private async withAuthLock<T>(key: string, ttlSeconds: number, action: () => Promise<T>) {
    const acquired = await this.cacheLockService.acquire(key, ttlSeconds);
    if (!acquired) {
      throw new HttpException(AUTH_ERROR.TOO_MANY_REQUESTS, HttpStatus.TOO_MANY_REQUESTS);
    }

    try {
      return await action();
    } finally {
      await this.cacheLockService.release(key);
    }
  }

  private withUserLoginLock<T>(userId: string, action: () => Promise<T>) {
    return this.withAuthLock(`auth:login:user:${userId}`, 5, action);
  }

  private withRefreshLock<T>(sessionId: string, action: () => Promise<T>) {
    return this.withAuthLock(`auth:refresh:session:${sessionId}`, 3, action);
  }

  /**
   * Premium-trial theo LẦN MỞ APP (xem user.entity premiumTrialActive/Used).
   * - Lần mở app ĐẦU TIÊN (chưa từng dùng trial): bật `premiumTrialActive=true`,
   *   đánh dấu `premiumTrialUsed=true` → cả phiên đầu dùng model/tutor Premium.
   * - Lần mở app sau: `premiumTrialActive=false`; nếu user FREE đang chọn tutor
   *   PREMIUM → revert `selectedCharacterId` về tutor FREE mặc định (Ava).
   * PAID không bị ảnh hưởng (luôn premium ở tầng dispatch).
   */
  private async applyPremiumTrialOnAppOpen(userId: string): Promise<void> {
    const u = await this.userRepository.findOne({
      where: { id: userId },
      select: [
        'id',
        'premiumTrialUsed',
        'premiumTrialActive',
        'paymentStatus',
        'selectedCharacterId',
      ],
    });
    if (!u) return;

    // Trial chỉ TIÊU khi phiên AI ĐẦU kết thúc (agent gọi consumePremiumTrial),
    // KHÔNG tiêu ở login. login/device fire nhiều lần mỗi lần mở app → ở đây
    // chỉ CẤP `active=true` (idempotent), không set `used`, không revert.
    if (!u.premiumTrialUsed) {
      if (!u.premiumTrialActive) {
        await this.userRepository.update({ id: userId }, { premiumTrialActive: true });
      }
      return;
    }

    // Đã tiêu trial → đảm bảo về Free + revert tutor.
    const patch: Partial<User> = {};
    if (u.premiumTrialActive) patch.premiumTrialActive = false;

    if (u.paymentStatus === PaymentStatus.FREE && u.selectedCharacterId) {
      const sel = await this.userRepository.manager.query(
        `SELECT unlock_type FROM characters WHERE id = $1 LIMIT 1`,
        [u.selectedCharacterId],
      );
      if (sel?.[0]?.unlock_type === 'PREMIUM') {
        const ava = await this.userRepository.manager.query(
          `SELECT id FROM characters WHERE unlock_type = 'FREE' ORDER BY created_at ASC LIMIT 1`,
        );
        if (ava?.[0]?.id) patch.selectedCharacterId = ava[0].id;
      }
    }

    if (Object.keys(patch).length > 0) {
      await this.userRepository.update({ id: userId }, patch);
    }
  }

  async loginDevice(payload: LoginDeviceDto) {
    // Hợp nhất timezone FE gửi (IANA `timeZone` ưu tiên DST-aware, fallback
    // `utcOffsetMinutes` số nguyên) → mọi set-site users.time_zone bên dưới dùng
    // giá trị đã chuẩn hoá. 2026-06-14.
    payload.timeZone = resolveTimeZoneInput(payload.timeZone, payload.utcOffsetMinutes) ?? undefined;
    const deviceCacheKey = CacheKeyRegistry.authDevice(payload.deviceId);
    const deviceUserCacheKey = CacheKeyRegistry.authDeviceUser(payload.deviceId);
    const now = new Date();

    let device = await this.cacheService.get<Device>(deviceCacheKey);
    if (!device) {
      device =
        (await this.deviceRepository.findOne({ where: { deviceId: payload.deviceId } })) ??
        undefined;
      if (device) {
        await this.cacheService.set(deviceCacheKey, device, CacheTtlRegistry.authDeviceLookup());
        if (device.userId) {
          await this.cacheService.set(
            deviceUserCacheKey,
            device.userId,
            CacheTtlRegistry.authDeviceLookup(),
          );
        }
      }
    }

    let user: User | null = null;
    let userId: string | null = null;
    let isNew = false;

    if (!device) {
      const existingUserByDevice = await this.userRepository.findOne({
        where: { deviceId: payload.deviceId },
      });

      if (existingUserByDevice) {
        userId = existingUserByDevice.id;
        await this.userRepository.update(
          { id: userId },
          { lastLoginAt: now, timeZone: payload.timeZone ?? null },
        );

        device = await this.deviceRepository.save(
          this.deviceRepository.create({
            deviceId: payload.deviceId,
            deviceCategory: payload.deviceCategory,
            provider: Provider.OTHER,
            userId,
          }),
        );

        isNew = Boolean(existingUserByDevice.isNew);
      } else {
        user = await this.userRepository.save(
          this.userRepository.create({
            deviceId: payload.deviceId,
            lastLoginAt: now,
            timeZone: payload.timeZone ?? null,
            isNew: true,
          }),
        );
        userId = user.id;

        device = await this.deviceRepository.save(
          this.deviceRepository.create({
            deviceId: payload.deviceId,
            deviceCategory: payload.deviceCategory,
            provider: Provider.OTHER,
            userId: user.id,
          }),
        );

        isNew = true;
      }
    } else {
      const cachedUserId = await this.cacheService.get<string>(deviceUserCacheKey);
      userId = cachedUserId ?? device.userId ?? null;
      if (userId) {
        const existing = await this.userRepository.findOne({ where: { id: userId } });
        const updated = await this.userRepository.update(
          { id: userId },
          { lastLoginAt: now, timeZone: payload.timeZone ?? null },
        );
        if (!updated.affected) {
          userId = null;
        } else {
          isNew = Boolean(existing?.isNew);
        }
      }

      if (!userId) {
        user = await this.userRepository.save(
          this.userRepository.create({
            deviceId: payload.deviceId,
            lastLoginAt: now,
            timeZone: payload.timeZone ?? null,
            isNew: true,
          }),
        );
        userId = user.id;
        await this.deviceRepository.update(
          { id: device.id },
          { userId: user.id, deviceCategory: payload.deviceCategory, provider: Provider.OTHER },
        );
        isNew = true;
      } else {
        await this.deviceRepository.update(
          { id: device.id },
          { deviceCategory: payload.deviceCategory, provider: Provider.OTHER },
        );
      }
    }

    if (userId) {
      const currentUser = await this.userRepository.findOne({ where: { id: userId } });
      isNew = Boolean(currentUser?.isNew);
    }

    await Promise.all([
      this.cacheService.set(deviceCacheKey, device, CacheTtlRegistry.authDeviceLookup()),
      this.cacheService.set(
        deviceUserCacheKey,
        userId ?? device.userId,
        CacheTtlRegistry.authDeviceLookup(),
      ),
      userId ? this.cacheInvalidation.invalidateUserAggregates(userId) : Promise.resolve(),
    ]);

    const finalUserId = userId ?? device.userId;

    // Premium-trial theo LẦN MỞ APP: lần mở app đầu tiên (login/device đầu) bật
    // trial; lần 2+ revert (best-effort, không chặn login nếu lỗi).
    if (finalUserId) {
      await this.applyPremiumTrialOnAppOpen(finalUserId).catch(() => undefined);
    }

    const { accessToken, refreshToken } = await this.withUserLoginLock(finalUserId, async () => {
      const currentUser = await this.userRepository.findOne({ where: { id: finalUserId } });
      const currentIsNew = Boolean(currentUser?.isNew);
      // Single-device: chặn nếu đã có session active ở thiết bị KHÁC (máy đầu thắng → ACCOUNT_IN_USE).
      await this.assertSessionOwnerOrThrow(finalUserId, payload.deviceId);
      isNew = currentIsNew;
      return this.issueTokens(finalUserId, payload.deviceId, payload.deviceCategory, payload.pushToken);
    });

    await this.coinService.grantDailyLoginIfEligible(finalUserId, payload.timeZone);

    return {
      success: true,
      message: isNew ? AUTH_MESSAGE.REGISTER_SUCCESS : AUTH_MESSAGE.LOGIN_SUCCESS,
      data: {
        accessToken,
        refreshToken,
        userId: userId ?? device.userId,
        isNew,
      },
    };
  }

  async loginSocial(payload: LoginSocialDto) {
    // Hợp nhất timezone (IANA ưu tiên, fallback utcOffsetMinutes) — xem loginDevice.
    payload.timeZone = resolveTimeZoneInput(payload.timeZone, payload.utcOffsetMinutes) ?? undefined;
    const decoded = await this.firebaseService.verifyIdToken(payload.idToken);

    let user = await this.userRepository.findOne({ where: { firebaseUid: decoded.uid } });
    let isNew = false;

    if (!user) {
      if (decoded.email) {
        user = await this.userRepository.findOne({ where: { email: decoded.email } });
        if (user) {
          user.firebaseUid = decoded.uid;
        }
      }

      if (!user) {
        user = this.userRepository.create({
          firebaseUid: decoded.uid,
          email: decoded.email ?? null,
          name: decoded.name ?? null,
          avatarUrl: decoded.picture ?? null,
          lastLoginAt: new Date(),
          isNew: true,
        });
        isNew = true;
      }
    }

    user.email = decoded.email ?? user.email;
    user.name = decoded.name ?? user.name;
    user.avatarUrl = decoded.picture ?? user.avatarUrl;
    user.lastLoginAt = new Date();
    user.timeZone = payload.timeZone ?? null;

    const savedUser = await this.userRepository.save(user);
    isNew = Boolean(savedUser.isNew);

    await this.cacheInvalidation.invalidateUserAggregates(savedUser.id);

    const { accessToken, refreshToken } = await this.withUserLoginLock(savedUser.id, async () => {
      const currentUser = await this.userRepository.findOne({ where: { id: savedUser.id } });
      const currentIsNew = Boolean(currentUser?.isNew);
      // Single-device: chặn nếu đã có session active ở thiết bị KHÁC (máy đầu thắng → ACCOUNT_IN_USE).
      await this.assertSessionOwnerOrThrow(savedUser.id, payload.deviceId);
      isNew = currentIsNew;
      return this.issueTokens(savedUser.id, payload.deviceId, payload.deviceCategory, payload.pushToken);
    });

    await this.coinService.grantDailyLoginIfEligible(savedUser.id, payload.timeZone);

    return {
      success: true,
      message: isNew ? AUTH_MESSAGE.REGISTER_SUCCESS : AUTH_MESSAGE.LOGIN_SUCCESS,
      data: {
        accessToken,
        refreshToken,
        userId: savedUser.id,
        isNew,
      },
    };
  }

  async refresh(payload: RefreshTokenDto) {
    let decoded: RefreshTokenPayload;
    try {
      decoded = await this.jwtService.verifyAsync(payload.refreshToken);
    } catch (error: unknown) {
      if (error instanceof Error && (error as { name?: string }).name === 'TokenExpiredError') {
        throw new UnauthorizedException(AUTH_ERROR.TOKEN_EXPIRED);
      }
      throw new UnauthorizedException(AUTH_ERROR.INVALID_TOKEN);
    }

    const { accessToken, refreshToken } = await this.withRefreshLock(
      decoded.sessionId,
      async () => {
        const refreshCache = await this.redisService.getCache<RefreshCache>(
          this.refreshKey(decoded.sessionId),
        );

        if (!refreshCache) {
          throw new UnauthorizedException(AUTH_ERROR.SESSION_NOT_FOUND);
        }

        const activeSession = await this.redisService.getCache<SessionCache>(
          this.sessionKey(decoded.sub),
        );

        if (!activeSession?.sessionId || activeSession.sessionId !== decoded.sessionId) {
          throw new UnauthorizedException(AUTH_ERROR.SESSION_NOT_FOUND);
        }

        if (
          refreshCache.version !== decoded.version ||
          refreshCache.familyId !== decoded.familyId
        ) {
          await Promise.all([
            this.redisService.clearCache(this.sessionKey(decoded.sub)),
            this.redisService.clearCache(this.refreshKey(decoded.sessionId)),
          ]);
          throw new UnauthorizedException(AUTH_ERROR.TOKEN_REUSE_DETECTED);
        }

        const nextVersion = decoded.version + 1;
        const newRefreshPayload: RefreshTokenPayload = {
          sub: decoded.sub,
          sessionId: decoded.sessionId,
          deviceCategory: decoded.deviceCategory,
          familyId: decoded.familyId,
          version: nextVersion,
        };

        const [nextAccessToken, nextRefreshToken] = await Promise.all([
          this.signAccessToken({
            userId: decoded.sub,
            sessionId: decoded.sessionId,
            deviceCategory: decoded.deviceCategory,
          }),
          this.signRefreshToken(newRefreshPayload),
          this.redisService.setCache(
            this.refreshKey(decoded.sessionId),
            { ...refreshCache, version: nextVersion },
            SESSION_TTL_SECONDS,
          ),
        ]).then((results) => [results[0], results[1]]);

        return { accessToken: nextAccessToken, refreshToken: nextRefreshToken };
      },
    );

    return {
      success: true,
      message: AUTH_MESSAGE.REFRESH_SUCCESS,
      data: { accessToken, refreshToken },
    };
  }

  async logout(userId: string, deviceCategory: DeviceCategory, sessionId: string) {
    const activeSession = await this.redisService.getCache<SessionCache>(this.sessionKey(userId));
    if (!activeSession?.sessionId || activeSession.sessionId !== sessionId) {
      throw new UnauthorizedException(AUTH_ERROR.SESSION_NOT_FOUND);
    }

    await Promise.all([
      this.redisService.clearCache(this.sessionKey(userId)),
      this.redisService.clearCache(this.refreshKey(sessionId)),
    ]);

    return {
      success: true,
      message: AUTH_MESSAGE.LOGOUT_SUCCESS,
      data: true,
    };
  }
}
