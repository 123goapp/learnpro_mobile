import { GetProgressPathQuery } from '@modules/evaluation/query/get-progress-path.query';
import { EvaluationService } from '@modules/evaluation/services/evaluation.service';
import { GetProgressPathHandler } from '@modules/evaluation/services/progress-evaluation.service';
import { UserProgressHistory } from '@modules/history/entities/history-progress-learning.entity';
import { LearningLesson } from '@modules/learning/entities/lesson.entity';
import { OpenAIService } from '@modules/openai/services/openai.service';
import { RankService } from '@modules/rank/services/rank.service';
import { HistoryRoleplayLivekit } from '@modules/role-play-livekit/entities/history-roleplay-livekit.entity';
import {
  Roleplay,
  TypeRoleplayLearning,
} from '@modules/role-play-livekit/entities/roleplay.entity';
import { ProgressSpeak } from '@modules/speaks/entities/progress-speak.entity';
import { Speak, TypeSpeak } from '@modules/speaks/entities/speak.entity';
import { UserStreak } from '@modules/streak/entities/user-streak.entity';
import { StreakService } from '@modules/streak/services/streak.service';
import { SupportChatService } from '@modules/support-chat/services/support-chat.service';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { toIntDeep } from '@share/utils/format-int.utils';
import { mapLevelToDescription } from '@share/utils/mapping-level.utils';
import { Level } from 'src/common/enums/level.enum';
import { Repository } from 'typeorm';
import { CacheInvalidationService } from '../../../common/cache/cache-invalidation.service';
import { CacheKeyRegistry } from '../../../common/cache/cache-key.registry';
import { CacheTtlRegistry } from '../../../common/cache/cache-ttl.registry';
import { CacheService } from '../../../common/cache/cache.service';
import { API_MESSAGE } from '../../../common/constants/api-message.constant';
import { buildPagination } from '../../../common/utils/pagination.util';
import { UserCharacterOwnership } from '../../character/entities/user-character-ownership.entity';
import { LessonHistorySummary } from '../../history/entities/lesson-history.entity';
import { User } from '../../user/entities/user.entity';
import { UserService } from '../../user/services/user.service';
import {
  PROFILE_MESSAGE,
  WORD_LEVEL_1,
  WORD_LEVEL_2,
  WORD_LEVEL_3,
  WORD_LEVEL_4,
  WORD_LEVEL_5,
} from '../const/profile.const';
import { CreateProfileDto } from '../dtos/create-profile.dto';
import { QueryProfileDto } from '../dtos/query-profile.dto';
import { UpdateProfilePreferencesDto } from '../dtos/update-profile-preferences.dto';
import { UpdateProfileDto } from '../dtos/update-profile.dto';
import { Profile } from '../entities/profile.entity';
import { Survey } from '@modules/survey/entities/survey.entity';
@Injectable()
export class ProfileService {
  constructor(
    @InjectRepository(Profile) private readonly profileRepository: Repository<Profile>,
    @InjectRepository(Survey) private readonly surveyRepository: Repository<Survey>,
    @InjectRepository(User) private readonly userRepository: Repository<User>,
    @InjectRepository(UserStreak) private readonly streakRepository: Repository<UserStreak>,
    @InjectRepository(LessonHistorySummary)
    private readonly lessonHistorySummaryRepository: Repository<LessonHistorySummary>,
    @InjectRepository(LearningLesson)
    private readonly learningLessonRepository: Repository<LearningLesson>,
    @InjectRepository(UserProgressHistory)
    private readonly userProgressHistoryRepository: Repository<UserProgressHistory>,
    @InjectRepository(ProgressSpeak)
    private readonly progressSpeakRepository: Repository<ProgressSpeak>,
    @InjectRepository(HistoryRoleplayLivekit)
    private readonly historyRoleplayRepository: Repository<HistoryRoleplayLivekit>,
    @InjectRepository(UserCharacterOwnership)
    private readonly ownershipRepository: Repository<UserCharacterOwnership>,
    private readonly cacheService: CacheService,
    private readonly cacheInvalidation: CacheInvalidationService,
    private readonly evaluationService: EvaluationService,
    private readonly userService: UserService,
    private readonly progressEvaluation: GetProgressPathHandler,
    private readonly rankService: RankService,
    private readonly streakService: StreakService,

    private readonly openAIService: OpenAIService,
    private readonly supportChatService: SupportChatService,
  ) {}

  async create(payload: CreateProfileDto) {
    const user = await this.userRepository.findOne({ where: { id: payload.userId } });
    if (!user) {
      throw new BadRequestException('User not found');
    }

    const existing = await this.profileRepository.findOne({ where: { userId: payload.userId } });
    if (existing) {
      throw new BadRequestException('Profile already exists for this user');
    }

    const profile = this.profileRepository.create({
      ...payload,
      currentLevel: payload.level,
    });
    const data = await this.profileRepository.save(profile);

    await this.cacheInvalidation.invalidateProfile(data.id, payload.userId);

    return {
      success: true,
      message: PROFILE_MESSAGE.CREATE_SUCCESS,
      data,
    };
  }

  async findAll(query: QueryProfileDto) {
    const cacheKey = CacheKeyRegistry.profileList(query);
    const data = await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const qb = this.profileRepository.createQueryBuilder('profile');

        if (query.nativeLanguage) {
          qb.andWhere('profile.nativeLanguage ILIKE :nativeLanguage', {
            nativeLanguage: `%${query.nativeLanguage}%`,
          });
        }

        if (query.gender) {
          qb.andWhere('profile.gender = :gender', { gender: query.gender });
        }

        if (query.level) {
          qb.andWhere('profile.level = :level', { level: query.level });
        }

        if (query.userId) {
          qb.andWhere('profile.userId = :userId', { userId: query.userId });
        }

        if (query.search) {
          qb.andWhere('profile.name ILIKE :search', { search: `%${query.search}%` });
        }

        return buildPagination(qb, query);
      },
      { ttl: CacheTtlRegistry.profile() },
    );

    return {
      success: true,
      message: API_MESSAGE.FETCH_SUCCESS,
      data,
    };
  }

  async findOne(id: string) {
    const cacheKey = CacheKeyRegistry.profileDetail(id);
    const profile = await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const entity = await this.profileRepository.findOne({ where: { id } });
        if (!entity) {
          throw new NotFoundException(PROFILE_MESSAGE.NOT_FOUND);
        }
        return entity;
      },
      { ttl: CacheTtlRegistry.profile() },
    );

    return {
      success: true,
      message: PROFILE_MESSAGE.FETCH_SUCCESS,
      data: profile,
    };
  }

  async findOneNullable(userId: string) {
    const cacheKey = CacheKeyRegistry.profileDetailNullAble(userId);

    return this.cacheService.getOrSet(
      cacheKey,
      async () => {
        return this.profileRepository.findOne({ where: { userId } });
      },
      { ttl: CacheTtlRegistry.profile() },
    );
  }

  async profileUserById(userId: string) {
    const cacheKey = CacheKeyRegistry.profileByUserPattern(userId);
    const profile = await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const [entity, user] = await Promise.all([
          this.profileRepository.findOne({ where: { userId } }),
          this.userRepository.findOne({
            where: { id: userId },
            select: ['id', 'balance', 'time', 'avatarUrl', 'email'],
          }),
        ]);
        if (!entity) {
          throw new NotFoundException(PROFILE_MESSAGE.NOT_FOUND);
        }
        return {
          ...entity,
          balance: Math.round(Number(user?.balance ?? 0)),
          time: Math.round(Number(user?.time ?? 0)),
          name: entity.name ?? '',
          avatar: user.avatarUrl,
          email: user.email,
        };
      },
      { ttl: CacheTtlRegistry.profile() },
    );

    let selected: Record<string, unknown> = {};
    try {
      selected = await this.userService.buildSelectedCharacterResponse(userId);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundException)) {
        throw error;
      }
    }

    const unreadAdminMessages = await this.supportChatService.countUnreadAdminMessages(userId);

    return {
      success: true,
      message: PROFILE_MESSAGE.FETCH_SUCCESS,
      data: {
        profile,
        selected,
        supportChat: {
          unreadAdminMessages,
        },
      },
    };
  }

  private clampPercent(value: number): number {
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(100, Math.round(value)));
  }

  private async getLearningCompletionProgressByLevel(userId: string, level: Level) {
    const lessons = await this.learningLessonRepository.find({
      where: { level },
      select: ['id'],
    });

    const lessonIds = lessons.map((lesson) => lesson.id);
    if (lessonIds.length === 0) {
      return { totalLessons: 0, completedLessons: 0, percent: 0 };
    }

    const [learningDoneRows, speakDoneRows, roleplayDoneRows] = await Promise.all([
      this.userProgressHistoryRepository
        .createQueryBuilder('uph')
        .select('DISTINCT uph.lessonId', 'lessonId')
        .where('uph.userId = :userId', { userId })
        .andWhere('uph.lessonId IN (:...lessonIds)', { lessonIds })
        .andWhere('uph.completionStatus = :status', { status: true })
        .getRawMany<{ lessonId: number }>(),
      this.progressSpeakRepository
        .createQueryBuilder('ps')
        .innerJoin(Speak, 's', 's.id = ps.lessonId')
        .select('DISTINCT ps.lessonId', 'lessonId')
        .where('ps.userId = :userId', { userId })
        .andWhere('ps.lessonId IN (:...lessonIds)', { lessonIds })
        .andWhere('ps.completionStatus = :status', { status: true })
        .andWhere('s.typeLearning = :typeLearning', { typeLearning: TypeSpeak.LEARNING })
        .getRawMany<{ lessonId: number }>(),
      this.historyRoleplayRepository
        .createQueryBuilder('hr')
        .innerJoin(Roleplay, 'r', 'r.id = hr.roleplayId')
        .select('DISTINCT hr.roleplayId', 'lessonId')
        .where('hr.userId = :userId', { userId })
        .andWhere('hr.roleplayId IN (:...lessonIds)', { lessonIds })
        .andWhere('hr.completionStatus = :status', { status: true })
        .andWhere('r.typeLearning = :typeLearning', { typeLearning: TypeRoleplayLearning.LEARNING })
        .getRawMany<{ lessonId: number }>(),
    ]);

    const learningDoneSet = new Set(learningDoneRows.map((row) => Number(row.lessonId)));
    const speakDoneSet = new Set(speakDoneRows.map((row) => Number(row.lessonId)));
    const roleplayDoneSet = new Set(roleplayDoneRows.map((row) => Number(row.lessonId)));

    let completedLessons = 0;
    for (const lessonId of lessonIds) {
      if (
        learningDoneSet.has(lessonId) &&
        speakDoneSet.has(lessonId) &&
        roleplayDoneSet.has(lessonId)
      ) {
        completedLessons += 1;
      }
    }

    return {
      totalLessons: lessonIds.length,
      completedLessons,
      percent: this.clampPercent((completedLessons / lessonIds.length) * 100),
    };
  }

  async findByUserId(userId: string) {
    await this.userRepository.update({ id: userId }, { isNew: false });

    const cacheKey = CacheKeyRegistry.profileByUser(userId);
    const profile = await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const [entity, user] = await Promise.all([
          this.profileRepository.findOne({ where: { userId } }),
          this.userRepository.findOne({
            where: { id: userId },
            select: ['id', 'balance', 'time', 'paymentStatus'],
          }),
        ]);
        if (!entity) {
          return {
            userId,
            nativeLanguage: user?.nativeLanguage ?? '',
            countryCode: '',
            age: '',
            gender: null,
            user: null,
            level: null,
            targetLevel: null,
            purpose: null,
            challenge: null,
            styleCorrection: null,
            prediction: null,
            balance: Math.round(Number(user?.balance ?? 0)),
            time: Math.round(Number(user?.time ?? 0)),
            paymentStatus: user?.paymentStatus ?? false,
            name: '',
          };
        }
        return {
          ...entity,
          balance: Math.round(Number(user?.balance ?? 0)),
          time: Math.round(Number(user?.time ?? 0)),
          paymentStatus: user?.paymentStatus ?? false,
          name: entity?.name ?? '',
        };
      },
      { ttl: CacheTtlRegistry.profile() },
    );

    // 2026-06-23 — `balance` (số dư coin) là field BIẾN ĐỘNG: coin được grant qua agent /
    // choke-point Home (vd hoàn thành LearnPath Tab1/Tab3 → grant-on-demand) cập nhật
    // `users.balance`. Cache `profile:user` (TTL 60s) + read-then-cache race (VERIFIED DEV:
    // getUserProfile trả balance CŨ 242 dù DB đã 1019, tới khi DEL cache mới ra 1019) →
    // getUserProfile phục vụ số dư CŨ tới ~60s → màn Home (getUserProfile → setUserProfile
    // GHI ĐÈ số mà gift `reward-status` vừa setBalance) hiện coin cũ "một lúc sau" mới lên.
    // → đọc balance TƯƠI ngoài cache + override (mirror premiumTrial/freeDailyLimit fresh-read).
    // Query rẻ (PK, select 1 cột); balance KHÔNG còn phục vụ stale từ cache profile:user.
    try {
      const freshUser = await this.userRepository.findOne({
        where: { id: userId },
        select: ['id', 'balance'],
      });
      if (freshUser && profile) {
        (profile as { balance?: number }).balance = Math.round(Number(freshUser.balance ?? 0));
      }
    } catch {
      // best-effort: lỗi đọc balance tươi → giữ giá trị cache (không vỡ luồng profile)
    }

    let selected: Record<string, unknown> = {};
    try {
      selected = await this.userService.buildSelectedCharacterResponse(userId);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundException)) {
        throw error;
      }
    }

    // Bug 2026-06-11/12: level hiện tại = `profile.level` (level user CHỌN ở
    // Profile = thanh tiến trình Home). Ưu tiên `level` hơn `currentLevel` vì
    // iOS picker chỉ ghi `level`, `currentLevel` có thể LỆCH (stale) → điểm Skill
    // + % phải theo level user chọn. KHÔNG dùng evaluation.currentLevel
    // (=mappedLevel theo điểm global).
    const currentLevel = ((profile as Profile).level ??
      (profile as Profile).currentLevel ??
      Level.A1) as Level;
    const [evaluation, streak] = await Promise.all([
      this.evaluationService.getEvaluationSnapshot(userId, currentLevel),
      this.streakRepository.findOne({ where: { userId } }),
    ]);
    const learningProgress = await this.getLearningCompletionProgressByLevel(userId, currentLevel);

    // Premium-trial (tươi, KHÔNG cache) để Home bật popup "hết trial". updateTime
    // (tiêu trial) + login (revert) đổi cờ này → tính mỗi lần gọi cho chính xác.
    const premiumTrial = await this.userService
      .getPremiumTrialState(userId)
      .catch(() => ({ active: false, downgraded: false }));

    // Free-daily-limit (tươi, KHÔNG cache) — additive. Để FE check BẤT CỨ LÚC NÀO
    // (vd khi bấm "Tiếp tục" trong popup review LearnPath/RolePlay) và bật popup
    // hết-quota NGAY, KHÔNG cần gọi token-livekit để có thông tin. Mirror
    // premiumTrial. Best-effort: lỗi → null (FE coi như chưa hết).
    const freeDailyLimit = await this.userService
      .getFreeDailyLimitState(userId)
      .catch(() => null);

    const levelMaxScoreRange: Record<number, number> = {
      [Level.A1]: 32,
      [Level.A2]: 48,
      [Level.B1]: 64,
      [Level.B2]: 78,
      [Level.C1]: 91,
    };

    return {
      success: true,
      message: PROFILE_MESSAGE.FETCH_SUCCESS,
      data: {
        profile,
        level: currentLevel,
        evaluation: {
          ...toIntDeep(evaluation),
          // 2026-06-03: was hardcoded `91` (a stale placeholder equal to
          // levelMaxScoreRange[C1]) which made the Home total score always
          // read 91 regardless of the user's real progress. Use the real
          // snapshot value from getEvaluationSnapshot (user_evaluation_summaries.total_score).
          totalScoreCurrent: Math.round(Number(evaluation?.totalScoreCurrent ?? 0)),
          // 2026-06-12: % tiến trình level = 80% BÀI HỌC (tịnh tiến, phản ánh từng
          // bước) + 20% ĐIỂM (chất lượng). Trước 50/50 → nửa điểm (avg pron/flu/comm
          // biến động) làm bar tụt thất thường. 80/20 cho bar chủ yếu đi theo nội
          // dung (mượt, biên độ tụt ≤20%); điểm vẫn ảnh hưởng nên 100% chỉ đạt khi
          // cả bài + điểm cao (đủ điều kiện lên level).
          progresLevel: this.clampPercent(
            learningProgress.percent * 0.8 +
              this.clampPercent(
                (Number(evaluation?.totalScoreCurrent ?? 0) /
                  (levelMaxScoreRange[currentLevel] || 1)) *
                  100,
              ) *
                0.2,
          ),
        },
        streak: {
          streakDays: streak?.streakDays ?? 0,
        },
        selected,
        premiumTrial,
        freeDailyLimit,
      },
    };
  }

  /**
   * "Số bài hoàn thành" trên màn Process = tổng bài hoàn thành 3 nguồn, TRÁNH
   * trùng (loại speak/roleplay nhúng trong LearnPath):
   *   - LearnPath lesson:   user_progress_history (distinct lessonId)
   *   - Speak STANDALONE:   progress_speak ⋈ speak.typeLearning='SPEAK'
   *   - RolePlay STANDALONE: history_roleplay_livekit ⋈ roleplay.typeLearning='ROLEPLAY'
   * (Trước đây chỉ đếm lesson_history_summary → thường = 0.)
   */
  private async countFinishedLessons(userId: string): Promise<number> {
    const rows = await this.userProgressHistoryRepository.manager.query(
      `SELECT
         (SELECT count(DISTINCT "lessonId") FROM user_progress_history
            WHERE "userId" = $1 AND "completionStatus" = true) AS learnpath,
         (SELECT count(DISTINCT ps."lessonId") FROM progress_speak ps
            JOIN speak s ON s.id = ps."lessonId"
            WHERE ps."userId" = $1 AND ps."completionStatus" = true
              AND s."typeLearning" = 'SPEAK') AS speak,
         (SELECT count(DISTINCT h."roleplayId") FROM history_roleplay_livekit h
            JOIN roleplay r ON r.id = h."roleplayId"
            WHERE h."userId" = $1 AND h."completionStatus" = true
              AND r."typeLearning" = 'ROLEPLAY') AS roleplay`,
      [userId],
    );
    const r = rows?.[0] ?? {};
    return Number(r.learnpath ?? 0) + Number(r.speak ?? 0) + Number(r.roleplay ?? 0);
  }

  async execute(query: GetProgressPathQuery): Promise<any> {
    const { userId } = query;
    const cacheKey = CacheKeyRegistry.progressEvaluation(userId);
    return this.cacheService.remember(cacheKey, CacheTtlRegistry.evaluationHistory(), async () => {
      const [scores, week, month, sixMonths, streak, ranks, finishedLessons, survey, userRow] =
        await Promise.all([
          this.findByUserId(userId),
          this.progressEvaluation.getWeeklyProgress(userId),
          this.progressEvaluation.getMonthlyProgress(userId),
          this.progressEvaluation.getSixMonthsProgress(userId),
          this.streakService.getStreakInfo(userId),
          this.rankService.getRankInfo(userId).catch(() => null),
          this.countFinishedLessons(userId),
          // Bug 2026-06-12: mục tiêu THỜI GIAN học trong survey để coach so nhịp.
          this.surveyRepository.findOne({ where: { userId } }).catch(() => null),
          // Bug 2026-06-12: nativeLanguage để viết prediction bằng tiếng mẹ đẻ.
          this.userRepository.findOne({ where: { id: userId } }).catch(() => null),
        ]);

      const profile = scores.data.profile;
      const evaluation = scores.data.evaluation;
      // Bug 2026-06-12: tiếng mẹ đẻ nằm trên PROFILE (`profiles.native_language`,
      // vd "Vietnamese (Tiếng Việt)") — KHÔNG phải `users.native_language` (thường
      // RỖNG → trước đây fallback English). Ưu tiên profile, fallback user.
      const nativeLanguage =
        (profile as { nativeLanguage?: string | null })?.nativeLanguage ??
        userRow?.nativeLanguage ??
        null;
      const currentLevel =
        (profile as Profile).currentLevel ?? evaluation.currentLevel ?? profile.level;
      const nextLevel = this.getNextLevel(currentLevel);

      const skills = Array.isArray(evaluation.averageSkillScores)
        ? (evaluation.averageSkillScores as Array<{ skill: string; score: number }>)
        : [];
      // Yêu cầu 2026-06-12 (3): "chưa học gì" → KHÔNG nhận xét, chỉ định hướng bài học.
      const hasLearned =
        Number(finishedLessons ?? 0) > 0 ||
        Number(evaluation.totalScoreCurrent ?? 0) > 0 ||
        Number(evaluation.progresLevel ?? 0) > 0;
      // Yêu cầu (2): bài LearnPath CỤ THỂ tiếp theo để giữ lịch trình.
      const nextLesson = await this.getNextLearnPathLesson(userId, currentLevel).catch(() => null);

      const promptArgs = {
        profile,
        overview: { coins: profile.balance ?? 0, streakDays: streak.streakDays, rank: ranks },
        stats: [
          { key: 'time', label: 'Time', value: Math.round(Number(profile.time ?? 0) / 3600), unit: 'h' },
          { key: 'finishedLessons', label: 'Finished lesson', value: finishedLessons, unit: '' },
          {
            key: 'levelProgress',
            label: `${mapLevelToDescription(currentLevel)}->${mapLevelToDescription(nextLevel)}`,
            value: evaluation.progresLevel,
            unit: '%',
          },
        ],
        currentLevelLabel: mapLevelToDescription(currentLevel),
        levelProgressPercent: Number(evaluation.progresLevel ?? 0),
        levelSkills: skills,
        surveyGoal: {
          timePractice: survey?.timePractice ?? null,
          practiceDaily: survey?.practiceDaily ?? null,
          achievement: survey?.achievement ?? [],
        },
        nativeLanguage,
        hasLearned,
        nextLesson: nextLesson ? { title: nextLesson.title } : null,
        progressPath: {
          goal: 90,
          evaluations: [
            { type: 'week', progress: week },
            { type: 'month', progress: month },
            { type: '6months', progress: sixMonths },
          ],
        },
        streak: {
          currentStreak: streak.streakDays,
          longestStreak: streak.longestStreak,
          streakFreezeRemaining: streak.streakFreezeRemaining,
        },
      };

      // Yêu cầu (4): nếu DỮ LIỆU HỌC chưa đổi → KHÔNG gọi LLM, giữ nhận xét cũ.
      // Signature gói mọi input ảnh hưởng nội dung; lưu Redis (không cần migration).
      const signature = JSON.stringify({
        fl: Number(finishedLessons ?? 0),
        ts: Math.round(Number(evaluation.totalScoreCurrent ?? 0)),
        lp: Math.round(Number(evaluation.progresLevel ?? 0)),
        sk: skills.map((s) => Math.round(Number(s.score ?? 0))),
        lv: Number(currentLevel),
        st: Number(streak.streakDays ?? 0),
        hl: hasLearned,
        nl: nextLesson?.id ?? null,
        ng: nativeLanguage ?? '',
        tp: survey?.timePractice ?? '',
        pd: survey?.practiceDaily ?? '',
      });
      const sigKey = `prediction_sig:${userId}`;
      const prevSig = await this.cacheService.get<string>(sigKey).catch(() => null);

      let prediction = profile.prediction ?? null;
      if (!prediction || prevSig !== signature) {
        const generated = await this.openAIService.callPrompt(
          this.buildPredictionPrompt(promptArgs),
        );
        if (generated) {
          prediction = generated;
          profile.prediction = generated;
          await this.profileRepository.update({ userId }, { prediction: generated });
          await this.cacheService.set(sigKey, signature, 60 * 60 * 24 * 30).catch(() => undefined);
        }
      } else {
        // Data học không đổi → tái dùng nhận xét đã lưu, tiết kiệm LLM.
        profile.prediction = prediction;
      }
      return {
        success: true,
        message: API_MESSAGE.FETCH_SUCCESS,
        data: {
          profile,
          overview: {
            coins: profile.balance ?? 0,
            streakDays: streak.streakDays,
            rank: ranks
              ? {
                  title: `${ranks.cefrLevel} Rank`,
                  position: ranks.position,
                  totalUsers: ranks.totalUsers,
                  score: Math.round(Number(ranks.score ?? 0)),
                  deltaRank: ranks.deltaRank,
                  percentile: ranks.percentile,
                  nextMilestoneScore: ranks.nextMilestoneScore,
                }
              : null,
          },
          stats: [
            {
              key: 'time',
              label: 'Time',
              value: Math.round(Number(profile.time ?? 0) / 3600), // user.time lưu GIÂY → đổi ra GIỜ
              unit: 'h',
            },
            {
              key: 'finishedLessons',
              label: 'Finished lesson',
              value: finishedLessons,
              unit: '',
            },
            {
              key: 'levelProgress',
              label: `${mapLevelToDescription(currentLevel)}->${mapLevelToDescription(nextLevel)}`,
              value: evaluation.progresLevel,
              unit: '%',
            },
          ],
          progressPath: {
            goal: 90,
            evaluations: [
              { type: 'week', progress: week },
              { type: 'month', progress: month },
              { type: '6months', progress: sixMonths },
            ],
          },
          skillAnalysis: evaluation.averageSkillScores,
          streak: {
            currentStreak: streak.streakDays,
            longestStreak: streak.longestStreak,
            lastSessionDate: streak.lastSessionDate,
            streakFreezeRemaining: streak.streakFreezeRemaining,
            recordDates: streak.recordDates,
          },
          rank: ranks,
        },
      };
    });
  }

  async update(id: string, payload: UpdateProfileDto) {
    const profile = await this.profileRepository.findOne({ where: { id } });
    if (!profile) {
      throw new NotFoundException(PROFILE_MESSAGE.NOT_FOUND);
    }

    if (payload.userId && payload.userId !== profile.userId) {
      const user = await this.userRepository.findOne({ where: { id: payload.userId } });
      if (!user) {
        throw new BadRequestException('User not found');
      }

      const existing = await this.profileRepository.findOne({ where: { userId: payload.userId } });
      if (existing) {
        throw new BadRequestException('Profile already exists for this user');
      }
    }

    Object.assign(profile, payload);
    const data = await this.profileRepository.save(profile);

    await this.cacheInvalidation.invalidateProfile(profile.id, profile.userId);

    return {
      success: true,
      message: PROFILE_MESSAGE.UPDATE_SUCCESS,
      data,
    };
  }

  /**
   * Yêu cầu 2026-06-12: bài LearnPath CỤ THỂ tiếp theo của user trong level hiện
   * tại (để prediction gợi ý "hôm nay học bài X"). = bài đầu tiên theo `order`
   * mà tab Học tập (user_progress_history) CHƯA hoàn thành. Hết bài → null.
   */
  private async getNextLearnPathLesson(
    userId: string,
    level: Level,
  ): Promise<{ id: number; title: string } | null> {
    const lessons = await this.learningLessonRepository.find({
      where: { level: Number(level) },
      order: { order: 'ASC' },
      select: ['id', 'title', 'order'],
    });
    if (!lessons.length) return null;

    const doneRows = await this.userProgressHistoryRepository
      .createQueryBuilder('uph')
      .select('DISTINCT uph.lessonId', 'lessonId')
      .where('uph.userId = :userId', { userId })
      .andWhere('uph.completionStatus = :status', { status: true })
      .getRawMany<{ lessonId: number }>();
    const done = new Set(doneRows.map((r) => Number(r.lessonId)));

    const next = lessons.find((l) => !done.has(l.id));
    return next ? { id: next.id, title: next.title } : null;
  }

  buildPredictionPrompt(data: {
    profile: { name: string; level: Level };
    overview: { coins: number; streakDays: number; rank: any };
    stats: Array<{ key: string; label: string; value: number; unit: string }>;
    progressPath: { goal: number; evaluations: Array<{ type: string; progress: any }> };
    streak: {
      currentStreak: number;
      longestStreak: number;
      streakFreezeRemaining: number;
    };
    // Bug 2026-06-12: coach theo LEVEL hiện tại + mục tiêu thời gian survey.
    currentLevelLabel?: string;
    levelProgressPercent?: number;
    levelSkills?: Array<{ skill: string; score: number }>;
    surveyGoal?: {
      timePractice?: string | null;
      practiceDaily?: string | null;
      achievement?: string[];
    };
    nativeLanguage?: string | null;
    // Yêu cầu 2026-06-12: chưa học gì → chỉ định hướng; gợi ý bài CỤ THỂ hôm nay.
    hasLearned?: boolean;
    nextLesson?: { title: string } | null;
  }): string {
    const { profile, overview, stats, streak } = data;

    const timeStat = stats.find((s) => s.key === 'time');
    const lessonStat = stats.find((s) => s.key === 'finishedLessons');
    const levelStat = stats.find((s) => s.key === 'levelProgress');

    const levelLabel = data.currentLevelLabel ?? String(profile.level);
    const levelPct = Math.round(Number(data.levelProgressPercent ?? levelStat?.value ?? 0));

    // Điểm skill per-level → mạnh/yếu nhất.
    const skills = (data.levelSkills ?? []).filter((s) => s && typeof s.score === 'number');
    const skillLines = skills.length
      ? skills.map((s) => `- ${s.skill}: ${Math.round(s.score)}/100`).join('\n')
      : '- (no skill data yet)';
    const sorted = [...skills].sort((a, b) => a.score - b.score);
    const weakest = sorted[0]?.skill ?? null;
    const strongest = sorted[sorted.length - 1]?.skill ?? null;

    // Map kỹ năng yếu → TÍNH NĂNG nên luyện hôm nay.
    const featureBySkill: Record<string, string> = {
      vocabulary: 'LearnPath (Học tập)',
      grammar: 'LearnPath (Học tập)',
      pronunciation: 'Speak (Nói)',
      fluency: 'Speak (Nói) or RolePlay (Nhập vai)',
      communication: 'RolePlay (Nhập vai) or Freetalk',
    };
    const suggestedFeature = weakest ? (featureBySkill[weakest] ?? 'RolePlay (Nhập vai)') : null;

    // Mục tiêu THỜI GIAN từ survey.
    const g = data.surveyGoal ?? {};
    const goalLine =
      g.timePractice || g.practiceDaily
        ? `- Time goal: ${[g.practiceDaily, g.timePractice].filter(Boolean).join(', ')}`
        : '- Time goal: not provided';

    const langLine = data.nativeLanguage
      ? `Write the ENTIRE note in the learner's native language: ${data.nativeLanguage}. Do NOT use English (feature names like LearnPath/RolePlay/Speak/Freetalk and level codes like A1 may stay as-is).`
      : `Write the note in English.`;

    const nextLessonName = data.nextLesson?.title ?? null;

    // NHÁNH 1 — chưa học gì: KHÔNG nhận xét, chỉ định hướng bài học hôm nay.
    if (data.hasLearned === false) {
      const todayLine = nextLessonName
        ? `Tell them to start TODAY with this specific lesson: "${nextLessonName}" in LearnPath (Học tập).`
        : `Tell them to start TODAY with the first lesson in LearnPath (Học tập).`;
      return `
You are an English learning coach AI. This learner has NOT completed any lesson yet.

HARD CONSTRAINTS:
- ${langLine}
- DO NOT evaluate, critique, or comment on performance/skills (there is no data yet).
- ONLY give a warm, motivating nudge with a concrete action for TODAY. ${todayLine}
- At most 100 words. One short paragraph. No bullet points, no markdown.

Learner:
- Name: ${profile.name}
- Current Level: ${levelLabel}
- Time goal: ${[g.practiceDaily, g.timePractice].filter(Boolean).join(', ') || 'not provided'}

Write a 1–3 sentence encouraging note that points them to today's lesson. ${data.nativeLanguage ? `Write in ${data.nativeLanguage}.` : ''}
`.trim();
    }

    // NHÁNH 2 — đã học: nhận xét + GỢI Ý BÀI CỤ THỂ HÔM NAY.
    const todayAction = nextLessonName
      ? `do the next LearnPath lesson "${nextLessonName}" (stay on schedule), OR practice ${suggestedFeature ?? 'RolePlay (Nhập vai)'} to improve their weakest skill (${weakest ?? 'n/a'})`
      : `practice ${suggestedFeature ?? 'RolePlay (Nhập vai)'} to improve their weakest skill (${weakest ?? 'n/a'})`;

    return `
You are an English learning coach AI. Write a PERSONALIZED, ENCOURAGING progress note addressed to the learner by name.

HARD CONSTRAINTS:
- ${langLine}
- At most 100 words. One short paragraph (or two). No bullet points, no markdown.
- MUST end with a clear "today" recommendation naming a SPECIFIC lesson or feature.

Cover, concisely:
1. CURRENT LEVEL completion progress (${levelLabel}: ${levelPct}% complete).
2. Strongest skill (${strongest ?? 'n/a'}) and the weakest to prioritize (${weakest ?? 'n/a'}).
3. Whether their pace/streak is on track for their time goal to finish ${levelLabel}.
4. TODAY'S ACTION — recommend they ${todayAction}.

Learner Profile:
- Name: ${profile.name}
- Current Level: ${levelLabel} (${levelPct}% complete)
- Rank: ${overview.rank ? `#${overview.rank.position}/${overview.rank.totalUsers}` : 'Not ranked'}

Per-skill scores at this level (0–100):
${skillLines}

Activity:
- Total study time: ${timeStat?.value ?? 0}h
- Lessons completed: ${lessonStat?.value ?? 0}
- Current streak: ${streak.currentStreak} days (longest ${streak.longestStreak})

Goal & next lesson:
${goalLine}
- Next LearnPath lesson: ${nextLessonName ?? '(level complete or none)'}
- Weakest skill → practice in: ${suggestedFeature ?? 'n/a'}

Tone: warm, specific, motivating. ${data.nativeLanguage ? `Write in ${data.nativeLanguage}.` : ''} STRICT: at most 100 words.
`.trim();
  }

  async updateByUserId(userId: string, payload: UpdateProfileDto) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new BadRequestException('User not found');
    }

    let profile = await this.profileRepository.findOne({ where: { userId } });
    if (!profile) {
      profile = this.profileRepository.create({ userId } as Profile);
    }

    Object.assign(profile, payload);
    // Bug 2026-06-11: đổi `level` ở Profile phải đổi CẢ `currentLevel`. Home +
    // đánh giá đọc theo `currentLevel` (ưu tiên hơn `level`); trước đây
    // Object.assign chỉ set `level`, `currentLevel` giữ cũ → Home vẫn hiển thị
    // điểm Skill + % của level CŨ. Đồng bộ currentLevel = level mới → điểm Skill
    // + % tính per-level theo level mới (getEvaluationSnapshot(level)).
    if (payload.level !== undefined && payload.level !== null) {
      profile.currentLevel = payload.level;
    }
    const data = await this.profileRepository.save(profile);

    await this.cacheInvalidation.invalidateProfile(data.id, userId);

    return {
      success: true,
      message: PROFILE_MESSAGE.UPDATE_SUCCESS,
      data,
    };
  }

  async updatePreferences(userId: string, payload: UpdateProfilePreferencesDto) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new BadRequestException('User not found');
    }

    if (payload.nativeLanguage) {
      user.nativeLanguage = payload.nativeLanguage;
      await this.userRepository.save(user);

      const profile = await this.profileRepository.findOne({ where: { userId } });
      if (profile) {
        profile.nativeLanguage = payload.nativeLanguage;
        await this.profileRepository.save(profile);
      }
    }

    // Tutor SPEAKING/TEACHING language ("Ngôn ngữ của gia sư"). Persisted on
    // the profile, distinct from nativeLanguage (translation language).
    // Additive: only written when the FE sends it; otherwise the tutor
    // language defaults to nativeLanguage at read time (agent-context).
    if (payload.responseLanguage) {
      const profile = await this.profileRepository.findOne({ where: { userId } });
      if (profile) {
        profile.responseLanguage = payload.responseLanguage;
        await this.profileRepository.save(profile);
      }
    }

    if (user.selectedCharacterId) {
      const ownership = await this.ownershipRepository.findOne({
        where: { userId, characterId: user.selectedCharacterId },
      });

      if (ownership) {
        if (payload.responseLength) {
          ownership.responseLength = payload.responseLength;
        }
        if (payload.feedbackStyle) {
          ownership.feedbackStyle = payload.feedbackStyle;
        }
        await this.ownershipRepository.save(ownership);
      }
    }

    await this.cacheInvalidation.invalidateUserAggregates(userId);

    return {
      success: true,
      message: 'Preferences updated successfully',
      data: {
        userId,
        nativeLanguage: payload.nativeLanguage ?? user.nativeLanguage,
        responseLanguage: payload.responseLanguage,
        responseLength: payload.responseLength,
        feedbackStyle: payload.feedbackStyle,
      },
    };
  }

  async remove(id: string) {
    const profile = await this.profileRepository.findOne({ where: { id } });
    if (!profile) {
      throw new NotFoundException(PROFILE_MESSAGE.NOT_FOUND);
    }

    await this.profileRepository.softRemove(profile);

    await this.cacheInvalidation.invalidateProfile(profile.id, profile.userId);

    return {
      success: true,
      message: PROFILE_MESSAGE.DELETE_SUCCESS,
      data: { id },
    };
  }

  async updateProfileLevelIfNeeded(userId: string | undefined, level?: Level) {
    if (!userId || !level) {
      return { levelChanged: false, currentLevel: undefined, previousLevel: undefined };
    }

    const profile = await this.profileRepository.findOne({ where: { userId } });
    if (!profile) {
      return { levelChanged: false, currentLevel: undefined, previousLevel: undefined };
    }

    const previousLevel = profile.level;

    // 2026-06-12: ĐỒNG BỘ level ↔ currentLevel khi AUTO qua level.
    // Hàm này chỉ được gọi SAU gate điều kiện (progresLevel>=100 && %bài>=100)
    // trong evaluation.service → set CẢ `level` LẪN `currentLevel` = mappedLevel
    // để lộ trình bài học + Home tự nâng theo (không chỉ currentLevel như cũ).
    // CHỈ NÂNG LÊN (không tự tụt): bỏ qua nếu level đạt được không cao hơn hiện tại.
    const baseLevel = Number(profile.level ?? profile.currentLevel ?? Level.A1);
    // CHỈ nâng +1 level/lần (không nhảy cóc dù điểm map ra level cao hơn) + chỉ LÊN.
    const target = Math.min(Number(level), baseLevel + 1);
    if (!Number.isFinite(target) || target <= baseLevel) {
      return {
        levelChanged: false,
        currentLevel: profile.currentLevel ?? profile.level,
        previousLevel,
      };
    }

    const nextLevel = target as Level;
    profile.level = nextLevel;
    profile.currentLevel = nextLevel;
    const data = await this.profileRepository.save(profile);
    await this.cacheInvalidation.invalidateProfile(data.id, userId);
    await this.cacheInvalidation.invalidateUserAggregates(userId);

    return {
      levelChanged: true,
      currentLevel: profile.level,
      previousLevel,
    };
  }

  async getWordByLevel() {
    const vocabs = this.resolveVocabByProgress();
    const messagesEachLevel: Record<Level, string> = {
      [Level.A1]:
        "You're just getting started — and that's exciting! Focus on learning the most common everyday words and short phrases. Try greeting people, naming objects around you, and practicing simple sentences every day.",
      [Level.A2]:
        'Good start! You can handle basic conversations and understand familiar topics. Now focus on expanding your vocabulary with action words and common phrases used in daily routines, shopping, and travel.',
      [Level.B1]:
        'Great job! You are becoming more confident using English in real-life situations. Now focus on expressing your ideas more clearly and learning phrases that native speakers commonly use.',
      [Level.B2]:
        'Well done! You can discuss a wide range of topics with confidence. Challenge yourself to read authentic content like articles and books, and pay attention to nuance, tone, and idiomatic expressions.',
      [Level.C1]:
        'Impressive! You use English fluently and flexibly for academic and professional purposes. Keep refining your precision — work on collocations, formal register, and the subtle differences between synonyms.',
      [Level.C2]:
        'Outstanding! Your vocabulary rivals that of an educated native speaker. Continue exploring literary texts, specialised fields, and regional varieties to keep your language rich, precise, and ever-growing.',
    };
    return {
      wordsEachLevel: [
        {
          level: Level.A1,
          words: WORD_LEVEL_1,
          messages: messagesEachLevel[Level.A1],
        },
        {
          level: Level.A2,
          words: WORD_LEVEL_2,
          messages: messagesEachLevel[Level.A2],
        },
        {
          level: Level.B1,
          words: WORD_LEVEL_3,
          messages: messagesEachLevel[Level.B1],
        },
        {
          level: Level.B2,
          words: WORD_LEVEL_4,
          messages: messagesEachLevel[Level.B2],
        },
        {
          level: Level.C1,
          words: WORD_LEVEL_5,
          messages: messagesEachLevel[Level.C1],
        },
      ],
      vocabsMethod: vocabs,
    };
  }

  getNextLevel(currentLevel: Level): Level {
    const levels = Object.values(Level) as Level[];
    const index = levels.indexOf(currentLevel);

    if (index === -1 || index === levels.length - 1) {
      return currentLevel;
    }

    return levels[index + 1];
  }

  async getWordByProgress() {
    return null;
  }

  private resolveVocabByProgress(): Record<Level, { word: number; vocab: number }[]> {
    const WORD_STEPS = [11, 21, 29, 30];

    const vocabByLevel: Record<Level, number[]> = {
      [Level.A1]: [200, 400, 700, 1000],
      [Level.A2]: [1100, 1200, 1800, 2200],
      [Level.B1]: [2100, 2500, 3500, 4000],
      [Level.B2]: [4200, 4500, 6000, 7000],
      [Level.C1]: [7200, 8000, 9000, 10000],
      [Level.C2]: [10000, 12000, 14000, 16000],
    };

    return Object.fromEntries(
      Object.entries(vocabByLevel).map(([level, vocabs]) => [
        level,
        vocabs.map((vocab, i) => ({
          word: WORD_STEPS[i],
          vocab,
        })),
      ]),
    ) as Record<Level, { word: number; vocab: number }[]>;
  }
}
