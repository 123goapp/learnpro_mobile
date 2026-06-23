import { EvaluationTypeEnum } from '@modules/evaluation/const/evaluation.const';
import { LessonBundle } from '@modules/lessons/entities/lesson-bundle.entity';
import { Profile } from '@modules/profile/entities/profile.entity';
import { StepContent } from '@modules/step/entities/step.entity';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { toIntDeep } from '@share/utils/format-int.utils';
import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';
import { CacheKeyRegistry } from 'src/common/cache/cache-key.registry';
import { CacheTtlRegistry } from 'src/common/cache/cache-ttl.registry';
import { CacheService } from 'src/common/cache/cache.service';
import { Level } from 'src/common/enums/level.enum';
import { IRootLearning } from 'src/database/seeds/dto/learning-path.interfaces';
import { DataSource, In, Repository } from 'typeorm';
import { UserProgressLearningLessonHistory } from '../../history/entities/history-progress-learning-lesson.entity';
import { UserProgressHistory } from '../../history/entities/history-progress-learning.entity';
import { CreateLearningDto, LearningQueryDto, UpdateLearningDto } from '../dtos/learning.dto';
import { LearningContent } from '../entities/content.entity';
import { LearningGrammarPoint } from '../entities/grammar-point.entity';
import { Learning } from '../entities/learning.entity';
import { LearningLesson } from '../entities/lesson.entity';
import { LearningLevel } from '../entities/level.entity';
import { LearningUnit } from '../entities/unit.entity';
import { LearningWord } from '../entities/word.entity';
import { ILearningResponse } from '../interfaces/learning.interface';
import { CoinService, COIN_COMPLETION_ENSURE_EVENT } from '@modules/coin/services/coin.service';
import { CoinTransactionSource } from '@modules/coin/entities/coin-transaction.entity';
import { OnEvent } from '@nestjs/event-emitter';

type LessonSummaryRow = {
  lessonId: number;
  completionStatus: boolean | null;
  completionPercentage: number;
  learningCompletionPercentage: number;
  speakCompletionPercentage: number;
  roleplayCompletionPercentage: number;
  // Bug 2026-06-11: high-water-mark "đã từng hoàn thành" (sticky). Tách khỏi
  // completionPercentage (giá trị thật) để FE: icon theo pct, unlock theo cờ này.
  everCompleted: boolean;
  updatedAt: Date | null;
};

@Injectable()
export class LearningService {
  private readonly logger = new Logger(LearningService.name);

  constructor(
    @InjectRepository(LearningLevel)
    private readonly levelRepository: Repository<LearningLevel>,
    @InjectRepository(Learning)
    private readonly learningRepository: Repository<Learning>,
    @InjectRepository(Profile)
    private readonly profileRepository: Repository<Profile>,
    @InjectDataSource()
    @InjectRepository(LessonBundle)
    private readonly lessonBundle: Repository<LessonBundle>,

    private readonly dataSource: DataSource,
    private readonly cacheService: CacheService,
    private readonly cacheInvalidation: CacheInvalidationService,
    private readonly coinService: CoinService,
  ) {}

  // Create a new learning entry
  async create(createLearningDto: CreateLearningDto): Promise<Learning> {
    const learning = this.learningRepository.create(createLearningDto);
    return await this.learningRepository.save(learning);
  }

  async findLessonByLevel(level: Level): Promise<number> {
    const cacheKey = CacheKeyRegistry.learningListLength(level);
    return this.cacheService.remember(cacheKey, CacheTtlRegistry.learningList(), async () => {
      const lessons = await this.dataSource.getRepository(LearningLesson).find({
        where: {
          level,
        },
      });
      return lessons.length;
    });
  }

  async findAllLevel(query: LearningQueryDto): Promise<ILearningResponse[]> {
    const { userId, unitId } = query;
    const profile = await this.profileRepository.findOne({ where: { userId } });
    // Bug 2026-06-12: danh sách lesson theo ĐÚNG level user CHỌN ở Profile =
    // cột `profile.level` (= thanh tiến trình trên Home). iOS picker "Điều chỉnh"
    // chỉ ghi `level`, KHÔNG ghi `currentLevel` → 2 field LỆCH (vd level=B1 nhưng
    // current_level=A2). Trước dùng `currentLevel`/`Math.max(...)` → lessons kẹt
    // theo current_level cũ, đổi level KHÔNG thấy đổi. Giờ drive thuần theo
    // `level` (fallback currentLevel) → đổi level (tăng/giảm) lessons theo ngay.
    const effectiveLevel = Number(profile?.level ?? profile?.currentLevel ?? Level.A1);
    const lvl =
      Number.isFinite(effectiveLevel) && effectiveLevel > 0
        ? effectiveLevel
        : Number(Level.A1);
    const minLevel = lvl;
    const maxLevel = lvl;
    const cacheKey = CacheKeyRegistry.learningList({ userId, unitId, userLevel: maxLevel });
    return this.cacheService.rememberWithLock(
      cacheKey,
      CacheTtlRegistry.learningList(),
      5,
      async () => {
        if (maxLevel) {
          const levelsToLoad = Array.from(
            { length: maxLevel - minLevel + 1 },
            (_, index) => minLevel + index,
          );

          const lessons = await this.dataSource.getRepository(LearningLesson).find({
            where: {
              level: In(levelsToLoad),
              ...(unitId ? { unit: { id: unitId } } : {}),
            },
            relations: ['unit', 'contents', 'contents.words', 'contents.grammarPoints'],
            order: { level: 'ASC', unit: { id: 'ASC' }, order: 'ASC' },
          });

          const highestLoadedLevel = levelsToLoad[levelsToLoad.length - 1] ?? maxLevel;

          const lessonIds = lessons.map((lesson) => lesson.id);
          const summaryRows = userId ? await this.getLessonSummaries(userId, lessonIds) : [];
          const summaryMap = new Map<number, LessonSummaryRow>(
            summaryRows.map((row) => [row.lessonId, row]),
          );
          const overallScoreMap = userId
            ? await this.getOverallScoreMap(userId, lessonIds)
            : new Map();

          const unitMap = new Map<number, LearningUnit>();
          for (const lesson of lessons) {
            if (!lesson.unit) continue;
            const unit = unitMap.get(lesson.unit.id) ?? {
              ...lesson.unit,
              lessons: [],
            };
            unit.lessons = [...(unit.lessons ?? []), lesson];
            unitMap.set(unit.id, unit);
          }

          const level = await this.levelRepository.findOne({
            where: { name: String(highestLoadedLevel) },
          });
          const units = [...unitMap.values()].sort((a, b) => a.id - b.id);

          return [
            {
              levelId: level?.id ?? maxLevel,
              name: Number(level.name),
              totalUnits: units.length,
              units: units.map((unit) => ({
                unitId: unit.id,
                title: unit.title,
                order: unit.order,
                lessons: (unit.lessons || [])
                  .sort((a, b) => a.order - b.order)
                  .map((lesson) => {
                    const progress = summaryMap.get(lesson.id);
                    return {
                      lessonId: lesson.id,
                      title: lesson.title,
                      type: lesson.type,
                      icon: lesson.icon,
                      order: lesson.order,
                      description: lesson.description,
                      completionStatus: progress?.completionStatus ?? null,
                      completionPercentage: progress?.completionPercentage ?? 0,
                      overallScore:
                        progress?.completionPercentage === 0
                          ? 0
                          : (toIntDeep(overallScoreMap.get(lesson.id)) ?? 0),
                      learningCompletionPercentage: progress?.learningCompletionPercentage ?? 0,
                      speakCompletionPercentage: progress?.speakCompletionPercentage ?? 0,
                      roleplayCompletionPercentage: progress?.roleplayCompletionPercentage ?? 0,
                      everCompleted: progress?.everCompleted ?? false,
                      lastPracticedAt: progress?.updatedAt ?? null,
                      contents: (lesson.contents || [])
                        .sort((a, b) => a.id - b.id)
                        .map((content) => ({
                          contentId: content.id,
                          title: content.title,
                          description: content.description,
                          exerciseWordsCount: content.words?.length || 0,
                          exerciseGrammarCount: content.grammarPoints?.length || 0,
                          exercise: ['Learning', 'Speak', 'Roleplay'],
                          words: (content.words || [])
                            .sort((a, b) => a.id - b.id)
                            .map((word) => ({
                              wordId: word.id,
                              text: word.text,
                              ipa: word.ipa,
                              pronunciationAudioUrl: word.pronunciationAudioUrl,
                              meaning: word.meaning,
                            })),
                          grammarPoints: (content.grammarPoints || [])
                            .sort((a, b) => a.id - b.id)
                            .map((grammarPoint) => ({
                              grammarPointId: grammarPoint.id,
                              grammarPoint: grammarPoint.grammarPoint,
                              example: grammarPoint.example,
                            })),
                        })),
                    };
                  }),
              })),
            },
          ];
        }

        const levels = await this.cacheService.rememberWithLock(
          CacheKeyRegistry.learningStructureAll(),
          CacheTtlRegistry.learningList(),
          10,
          async () =>
            await this.levelRepository.find({
              relations: [
                'units',
                'units.lessons',
                'units.lessons.contents',
                'units.lessons.contents.words',
                'units.lessons.contents.grammarPoints',
              ],
              order: { id: 'ASC' },
            }),
        );

        const lessonIds = levels.flatMap((level) =>
          (level.units ?? []).flatMap((unit) => (unit.lessons ?? []).map((lesson) => lesson.id)),
        );

        const summaryRows = userId ? await this.getLessonSummaries(userId, lessonIds) : [];
        const summaryMap = new Map<number, LessonSummaryRow>(
          summaryRows.map((row) => [row.lessonId, row]),
        );
        const overallScoreMap = userId
          ? await this.getOverallScoreMap(userId, lessonIds)
          : new Map();

        return Promise.all(
          levels.map(async (level) => {
            const allUnits = level.units || [];
            const selectedUnits = unitId ? allUnits.filter((unit) => unit.id === unitId) : allUnits;

            return {
              levelId: level.id,
              name: Number(level.name),
              totalUnits: allUnits.length,
              units: selectedUnits
                .sort((a, b) => a.id - b.id)
                .map((unit) => ({
                  unitId: unit.id,
                  title: unit.title,
                  lessons: (unit.lessons || [])
                    .sort((a, b) => a.order - b.order)
                    .map((lesson) => {
                      const progress = summaryMap.get(lesson.id);
                      return {
                        lessonId: lesson.id,
                        title: lesson.title,
                        type: lesson.type,
                        icon: lesson.icon,
                        description: lesson.description,
                        order: lesson.order,
                        completionStatus: progress?.completionStatus ?? null,
                        completionPercentage: progress?.completionPercentage ?? 0,
                        overallScore:
                          progress?.completionPercentage === 0
                            ? 0
                            : (overallScoreMap.get(lesson.id) ?? 0),
                        learningCompletionPercentage: progress?.learningCompletionPercentage ?? 0,
                        speakCompletionPercentage: progress?.speakCompletionPercentage ?? 0,
                        roleplayCompletionPercentage: progress?.roleplayCompletionPercentage ?? 0,
                        everCompleted: progress?.everCompleted ?? false,
                        lastPracticedAt: progress?.updatedAt ?? null,
                        contents: (lesson.contents || [])
                          .sort((a, b) => a.id - b.id)
                          .map((content) => ({
                            contentId: content.id,
                            title: content.title,
                            description: content.description,
                            exerciseWordsCount: content.words?.length || 0,
                            exerciseGrammarCount: content.grammarPoints?.length || 0,
                            exercise: ['Learning', 'Speak', 'Roleplay'],
                            words: (content.words || [])
                              .sort((a, b) => a.id - b.id)
                              .map((word) => ({
                                wordId: word.id,
                                text: word.text,
                                ipa: word.ipa,
                                pronunciationAudioUrl: word.pronunciationAudioUrl,
                                meaning: word.meaning,
                              })),
                            grammarPoints: (content.grammarPoints || [])
                              .sort((a, b) => a.id - b.id)
                              .map((grammarPoint) => ({
                                grammarPointId: grammarPoint.id,
                                grammarPoint: grammarPoint.grammarPoint,
                                example: grammarPoint.example,
                              })),
                          })),
                      };
                    }),
                })),
            };
          }),
        );
      },
    );
  }

  private avg(values: Array<number | null | undefined>, ignoreZero = false): number {
    const filtered = values.filter((v) => typeof v === 'number' && !Number.isNaN(v)) as number[];
    const usable = ignoreZero ? filtered.filter((v) => v > 0) : filtered;
    if (usable.length === 0) return 0;
    return usable.reduce((sum, value) => sum + value, 0) / usable.length;
  }

  private async getLearningCompletionProgressByLevel(
    userId: string,
    level: Level,
  ): Promise<number> {
    const currentLevel = Number(level);
    if (!userId || !Number.isFinite(currentLevel) || currentLevel <= 0) return 0;

    const lessons = await this.dataSource.getRepository(LearningLesson).find({
      where: { level: currentLevel as Level },
      select: ['id'],
    });

    const lessonIds = lessons.map((lesson) => lesson.id);
    if (lessonIds.length === 0) return 0;

    const summaryRows = await this.getLessonSummaries(userId, lessonIds);
    const completedLessons = summaryRows.filter((row) => row.completionStatus === true).length;

    return Math.round((completedLessons / lessonIds.length) * 100);
  }

  /**
   * 2026-06-23 — Grant-on-demand cho reward-status (fix "nhận coin báo lỗi" Tab1 Learn / Tab3 Roleplay):
   * coin Learn/Roleplay grant ở choke-point Home /learning — MUỘN hơn lúc FE poll reward-status. reward-status
   * phát COIN_COMPLETION_ENSURE_EVENT khi chưa grant → listener fetch lesson của level user + getLessonSummaries
   * (bypass cache findAllLevel) → grant idempotent (chỉ khi completionStatus=true thật → không exploit). Best-effort.
   */
  @OnEvent(COIN_COMPLETION_ENSURE_EVENT)
  async ensureCompletionGrantsOnDemand(payload: { userId: string }): Promise<void> {
    const userId = payload?.userId;
    if (!userId) return;
    try {
      const profile = await this.profileRepository.findOne({ where: { userId } });
      const lvl = Number(profile?.level ?? profile?.currentLevel ?? Level.A1) || Number(Level.A1);
      const lessons = await this.dataSource
        .getRepository(LearningLesson)
        .find({ where: { level: lvl }, select: ['id'] });
      const lessonIds = lessons.map((l) => l.id);
      if (lessonIds.length) {
        await this.getLessonSummaries(userId, lessonIds);
      }
    } catch {
      // best-effort — lỗi grant on-demand KHÔNG chặn reward-status
    }
  }

  private async getLessonSummaries(
    userId: string,
    lessonIds: number[],
  ): Promise<LessonSummaryRow[]> {
    if (lessonIds.length === 0) {
      return [];
    }

    const rows = await this.dataSource.query(
      `
      SELECT
        lb."id" AS "lessonId",

        lb."learningLessonId" AS "learningLessonId",
        lb."speakId" AS "speakId",
        lb."roleplayId" AS "roleplayId",

        COALESCE(lh."completionPercentage", 0) AS "learningCompletionPercentage",
        COALESCE(sh."completionPercentage", 0) AS "speakCompletionPercentage",
        COALESCE(rh."completionPercentage", 0) AS "roleplayCompletionPercentage",
        CASE WHEN rh."updatedAt" IS NULL THEN false ELSE true END AS "hasRoleplayHistory",
        COALESCE(rh."hasUserMessage", false) AS "hasRoleplayUserMessage",
        COALESCE(rh."attempt", 1) AS "roleplayAttempt",
        COALESCE(lhs."everCompleted", false) AS "everCompleted",
        COALESCE(lhs."learnAttempt", 1) AS "learnAttempt",
        COALESCE(lhs."attempt", 1) AS "allTabsAttempt",

        ROUND(
          (
            COALESCE(lh."completionPercentage", 0)
            + COALESCE(sh."completionPercentage", 0)
            + COALESCE(rh."completionPercentage", 0)
          ) / 3.0,
          0
        )::int AS "completionPercentage",

        CASE
          WHEN (
            COALESCE(lh."completionPercentage", 0)
            + COALESCE(sh."completionPercentage", 0)
            + COALESCE(rh."completionPercentage", 0)
          ) / 3.0 >= 100
          THEN true
          ELSE false
        END AS "completionStatus",

        CASE
          WHEN lh."updatedAt" IS NULL
            AND sh."updatedAt" IS NULL
            AND rh."updatedAt" IS NULL
          THEN NULL
          ELSE GREATEST(
            COALESCE(lh."updatedAt", '1970-01-01'::timestamptz),
            COALESCE(sh."updatedAt", '1970-01-01'::timestamptz),
            COALESCE(rh."updatedAt", '1970-01-01'::timestamptz)
          )
        END AS "updatedAt"

      FROM "lesson_bundle" lb

      LEFT JOIN "learning_lesson" ll
        ON ll."id" = lb."learningLessonId"

      -- ORDER BY completionPercentage DESC, updatedAt DESC:
      -- After a user completes a lesson then opens it again, we end up with
      -- TWO progress rows for the same (userId, lessonId):
      --   row A: completionStatus=true, completionPercentage=90 (older)
      --   row B: completionStatus=false, completionPercentage=0 (newer)
      -- Plain ORDER-BY-updatedAt-DESC picks row B which has 0 percent;
      -- iOS reads 0 percent and renders the introduction popup (no
      -- Restart button). Picking the highest-percent row first (tiebreak
      -- by recency) returns the 90 row and iOS shows the Restart popup.
      -- For the common single-row case the ORDER BY is a no-op.
      LEFT JOIN LATERAL (
        SELECT
          h."completionPercentage",
          h."updatedAt"
        FROM "user_progress_history" h
        WHERE h."userId" = $1
          AND h."lessonId" = lb."learningLessonId"
        ORDER BY h."completionPercentage" DESC NULLS LAST,
                 h."updatedAt" DESC
        LIMIT 1
      ) lh ON true

      LEFT JOIN LATERAL (
        SELECT
          h."completionPercentage",
          h."updatedAt"
        FROM "progress_speak" h
        WHERE h."userId" = $1
          AND h."lessonId" = lb."speakId"
        ORDER BY h."completionPercentage" DESC NULLS LAST,
                 h."updatedAt" DESC
        LIMIT 1
      ) sh ON true

      LEFT JOIN LATERAL (
        SELECT
          h."completionPercentage",
          h."updatedAt",
          h."attempt",
          EXISTS (
            SELECT 1
            FROM "progress_roleplay_livekit" p
            WHERE p."historyRoleplayId" = h."id"
              AND p."userType" = 'user'
              AND COALESCE(NULLIF(TRIM(p."text"), ''), '') <> ''
          ) AS "hasUserMessage"
        FROM "history_roleplay_livekit" h
        WHERE h."userId" = $1
          AND h."roleplayId" = lb."roleplayId"
        ORDER BY h."completionPercentage" DESC NULLS LAST,
                 h."updatedAt" DESC
        LIMIT 1
      ) rh ON true

      -- Sticky unlock high-water-mark. Survives a reset (the reset path keeps
      -- this row, only zeroing its percentages), so a lesson the user already
      -- completed stays reported as completed and cannot be re-locked when an
      -- earlier lesson is reset.
      -- NOTE: lesson_history_summary."userId" is "character varying" whereas the
      -- other history tables (user_progress_history / progress_speak /
      -- history_roleplay_livekit) store "userId" as uuid. Postgres infers $1 as
      -- uuid from those earlier comparisons, so an uncast "lhs.userId = $1"
      -- becomes "varchar = uuid" → QueryFailedError (operator does not exist).
      -- Cast the varchar side to uuid so the whole query agrees on one type.
      LEFT JOIN "lesson_history_summary" lhs
        ON lhs."userId"::uuid = $1
        AND lhs."lessonId" = lb."id"

      WHERE lb."id" = ANY($2::int[])

      ORDER BY ll."order" ASC NULLS LAST, lb."id" ASC
    `,
      [userId, lessonIds],
    );

    await this.grantCompletionCoinsFromSummaries(userId, rows);

    let hasActiveLesson = false;
    let hasCompletedBefore = false;

    // Lessons observed at 100% on this read whose sticky flag is not yet set —
    // persisted after the map so future resets keep them unlocked.
    const lessonIdsToMarkUnlocked: number[] = [];

    const result = rows.map((row: Record<string, unknown>) => {
      const normalizePercentage = (value: unknown): number => {
        const numericValue = Number(value ?? 0);
        if (!Number.isFinite(numericValue) || numericValue <= 0) return 0;
        if (numericValue > 0 && numericValue < 1) return 1;
        return numericValue;
      };

      const hasRoleplayUserMessage =
        row.hasRoleplayUserMessage === true ||
        row.hasRoleplayUserMessage === 'true' ||
        row.hasRoleplayUserMessage === 1 ||
        row.hasRoleplayUserMessage === '1';

      const roleplayCompletionPercentageRaw = normalizePercentage(row.roleplayCompletionPercentage);
      const roleplayCompletionPercentage =
        hasRoleplayUserMessage && roleplayCompletionPercentageRaw === 0
          ? 1
          : roleplayCompletionPercentageRaw;

      const learningCompletionPercentage = normalizePercentage(row.learningCompletionPercentage);
      const speakCompletionPercentage = normalizePercentage(row.speakCompletionPercentage);
      // Real (live) overall percentage from the 3 source tables. Drives
      // completionStatus, level-progress counting and coin grants — these must
      // reflect the post-reset truth (a reset DOES delete the source rows).
      const realCompletionPercentage = Math.round(
        (learningCompletionPercentage + speakCompletionPercentage + roleplayCompletionPercentage) /
          3,
      );

      const storedEverCompleted =
        row.everCompleted === true ||
        row.everCompleted === 'true' ||
        row.everCompleted === 1 ||
        row.everCompleted === '1';

      const lessonId = Number(row.lessonId ?? 0);
      if (realCompletionPercentage >= 100 && !storedEverCompleted && lessonId > 0) {
        lessonIdsToMarkUnlocked.push(lessonId);
      }

      // Bug 2026-06-21 (Home "Done" trễ — everCompleted LAG 1 GET): the FE gates the
      // "Done" badge AND the next-lesson unlock on everCompleted
      // (`LearningViewModel.mapUnitsToUIModel`: `.completed` cần
      // `completionStatus && pct>=100 && isEverCompleted`; `currentIndex` = lesson
      // đầu tiên `everCompleted==false`). Trả về CHỈ cờ STORED nghĩa là GET ĐẦU TIÊN
      // sau khi học xong report everCompleted=false (nó chỉ QUEUE upsert ở trên cho
      // lần đọc SAU) → Home đứng not-Done + lesson kế chưa unlock cho tới GET thứ 2 /
      // hết TTL cache → đúng triệu chứng "học xong 3 tab chưa Done, ~5' sau mới tự
      // Done". Một lesson đạt 100% trên CHÍNH read này = ĐÃ từng hoàn thành → report
      // ngay. (Upsert ở trên VẪN persist cờ sticky — gate theo storedEverCompleted
      // nên vẫn chạy; one-way unlock cho reset không đổi vì storedEverCompleted giữ
      // true sau reset.)
      const everCompleted = storedEverCompleted || realCompletionPercentage >= 100;

      // Bug 2026-06-19 (reset lesson đã ✓ → màn Home hiện .LOCKED): completionPercentage
      // giờ trả % THẬT, KHÔNG ép 100 khi everCompleted.
      // Lịch sử: Bug #99 (2026-06-04) ép 100 vì FE-thời-đó khóa THUẦN theo
      // completionPercentage==0. NHƯNG FE HIỆN TẠI khóa/unlock theo `everCompleted`
      // (sticky): `currentIndex = lesson đầu tiên everCompleted==false` — KHÔNG
      // dùng completionPercentage cho unlock nữa. Việc ép 100 giờ PHẢN TÁC DỤNG:
      // reset-lesson (everCompleted=true, completionStatus=false) → FE rớt vào
      // .locked vì nhánh `.inProgress` của FE cần `completionPercentage < 100` mà
      // % bị ép 100 → trượt hết .completed/.inProgress/.current → .locked.
      // Trả % THẬT (<100 sau reset) → FE → .inProgress ("đang học lại"); unlock
      // vẫn ONE-WAY qua `everCompleted` (lesson đã ✓ giữ everCompleted=true → không
      // bao giờ thành currentIndex → KHÔNG re-lock lesson sau — bất biến #99 giữ
      // nguyên, chỉ đổi cơ chế từ %==100 sang everCompleted). Sub-field % vẫn THẬT.
      const completionPercentage =
        realCompletionPercentage >= 100 ? 100 : realCompletionPercentage;

      const isCompleted =
        row.completionStatus === true ||
        row.completionStatus === 'true' ||
        row.completionStatus === 1 ||
        row.completionStatus === '1' ||
        realCompletionPercentage >= 100;

      const isIncomplete =
        row.completionStatus === false ||
        row.completionStatus === 'false' ||
        row.completionStatus === 0 ||
        row.completionStatus === '0';

      let completionStatus: boolean | null = null;

      if (isCompleted) {
        completionStatus = true;
        hasCompletedBefore = true;
      } else if (!hasActiveLesson && isIncomplete) {
        completionStatus = false;
        hasActiveLesson = true;
      } else if (!hasActiveLesson && hasCompletedBefore) {
        completionStatus = false;
        hasActiveLesson = true;
      }

      return {
        lessonId,

        completionStatus,

        completionPercentage,
        learningCompletionPercentage,
        speakCompletionPercentage,
        roleplayCompletionPercentage,
        everCompleted,

        updatedAt: row.updatedAt ? new Date(String(row.updatedAt)) : null,
      };
    });

    // Persist the sticky unlock flag for lessons observed at 100% on this read.
    // Best-effort: a failure here must never break the Home/lesson listing.
    if (lessonIdsToMarkUnlocked.length > 0) {
      await this.markLessonsUnlocked(userId, lessonIdsToMarkUnlocked);
    }

    return result;
  }

  /**
   * Idempotently records the sticky unlock high-water-mark
   * (`lesson_history_summary.everCompleted = true`) for lessons just observed at
   * 100%. Upserts so an agent-driven completion (which never creates a
   * lesson_history_summary row) still gets a row carrying the flag. NEVER cleared
   * by a reset (the reset path keeps this row), which is exactly what keeps a
   * previously-completed lesson unlocked. Best-effort.
   */
  private async markLessonsUnlocked(userId: string, lessonIds: number[]): Promise<void> {
    if (!userId || !Array.isArray(lessonIds) || lessonIds.length === 0) return;
    const uniqueIds = [...new Set(lessonIds.filter((id) => Number.isFinite(id) && id > 0))];
    if (uniqueIds.length === 0) return;
    try {
      await this.dataSource.query(
        `
        INSERT INTO "lesson_history_summary" ("userId", "lessonId", "everCompleted")
        SELECT $1, x, true FROM UNNEST($2::int[]) AS x
        ON CONFLICT ("userId", "lessonId")
        DO UPDATE SET "everCompleted" = true
        `,
        [userId, uniqueIds],
      );
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`markLessonsUnlocked failed (non-fatal): ${message}`);
    }
  }

  /**
   * Backend-side safety net for the LEARN (+5) and ROLEPLAY (+10) completion
   * coin rewards on the LEARNING-PATH (Home) flow.
   *
   * Root cause: the livekit-agents (agent-learnpath / agent-roleplay) write
   * lesson completion DIRECTLY to the source tables
   * (`user_progress_history.completionStatus` /
   * `history_roleplay_livekit.completionStatus`) and invalidate Redis
   * themselves — they never call the HTTP endpoints that hold the grants
   * (`POST /agent/next-instruction`, `.../save-task-done`). So for the
   * agent-driven flow those completion coins were never persisted (verified in
   * prod: zero `complete_lesson_learn` / `complete_lesson_roleplay` rows ever).
   *
   * `getLessonSummaries()` is the one backend path the app RELIABLY hits right
   * after completion: iOS calls `GET /learning` when returning Home, and the
   * agent has just invalidated `cache:learning:list:*`, so this recomputes and
   * OBSERVES the agent-written completion. We grant idempotently using the SAME
   * keys as the app-driven sites — `complete_learn:${userId}:${learningLessonId}`
   * (= user_progress_history.lessonId) and
   * `complete_roleplay:${userId}:${roleplayId}` — so the reward is exactly-once
   * across every entry path (agent OR app). Learning-path roleplays are
   * LEARNING-type → default amount (10); the standalone-roleplay +30 override
   * stays owned by saveTaskDoneInLesson. Best-effort: a coin failure must never
   * break the Home/lesson listing.
   */
  private async grantCompletionCoinsFromSummaries(
    userId: string,
    rows: Array<Record<string, unknown>>,
  ): Promise<void> {
    if (!userId || !Array.isArray(rows) || rows.length === 0) {
      return;
    }

    const isComplete = (value: unknown): boolean => Number(value ?? 0) >= 100;

    try {
      for (const row of rows) {
        const learningLessonId = Number(row.learningLessonId ?? 0);
        if (learningLessonId > 0 && isComplete(row.learningCompletionPercentage)) {
          // Bug 1: attempt-scoped so a learn reset + re-completion re-grants.
          const learnAttempt = Number(row.learnAttempt ?? 1);
          await this.coinService.applyBySourceOnce(
            userId,
            CoinTransactionSource.COMPLETE_LESSON_LEARN,
            `complete_learn:${userId}:${learningLessonId}:a${learnAttempt}`,
          );
        }

        const roleplayId = Number(row.roleplayId ?? 0);
        if (roleplayId > 0 && isComplete(row.roleplayCompletionPercentage)) {
          // Bug 1: attempt-scoped so a roleplay reset + re-completion re-grants.
          const roleplayAttempt = Number(row.roleplayAttempt ?? 1);
          await this.coinService.applyBySourceOnce(
            userId,
            CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY,
            `complete_roleplay:${userId}:${roleplayId}:a${roleplayAttempt}`,
          );
        }

        // Bug 2026-06-19 (không cộng +20 khi xong cả 3 tab): COMPLETE_ALL_TABS (+20)
        // TRƯỚC ĐÂY chỉ grant ở `getOverallResultStream` (màn Kết quả tổng) → phụ
        // thuộc FE có mở màn đó không; nếu không hit thì không cộng (cùng lớp
        // golden-rule: agent ghi completion trực tiếp). Grant luôn ở choke-point Home
        // /learning (FE LUÔN gọi) khi CẢ 3 tab đạt 100%. Idempotent CÙNG KEY với
        // getOverallResultStream (`complete_all_tabs:<user>:<bundle>:a<attempt>`,
        // attempt = lesson_history_summary.attempt) → exactly-once xuyên 2 đường,
        // reset đủ-3-tab lại re-grant theo attempt mới.
        const bundleId = Number(row.lessonId ?? 0);
        if (
          bundleId > 0 &&
          isComplete(row.learningCompletionPercentage) &&
          isComplete(row.speakCompletionPercentage) &&
          isComplete(row.roleplayCompletionPercentage)
        ) {
          const allTabsAttempt = Number(row.allTabsAttempt ?? 1);
          await this.coinService.applyBySourceOnce(
            userId,
            CoinTransactionSource.COMPLETE_ALL_TABS,
            `complete_all_tabs:${userId}:${bundleId}:a${allTabsAttempt}`,
          );
        }
      }
    } catch {
      // Swallow: the completion-coin grant is a side effect layered on top of a
      // read path — it must never block the lesson listing / Home render.
    }
  }

  private async getOverallScoreMap(
    userId: string,
    lessonIds: number[],
  ): Promise<Map<number, number>> {
    if (lessonIds.length === 0) {
      return new Map();
    }

    // Bug 2026-06-19 (điểm Item lesson Home TOÀN 89): `evaluation_histories.lesson_id`
    // dùng 3 ID-SPACE KHÁC nhau theo tab — LEARNING=learningLessonId, SPEAK=speakId,
    // ROLEPLAY=roleplayId — KHÔNG phải bundle id. Query cũ lọc `lesson_id = ANY(bundleIds)`
    // → CHỈ LEARNING khớp (learningLessonId trùng bundle id ở các lesson đầu) → overall =
    // chỉ điểm phát âm LEARNING (cluster ~88-89) → mọi lesson hiện ~89. Phải JOIN
    // lesson_bundle, match eval theo ĐÚNG cột id của từng tab (discriminate bằng
    // evaluation_type để KHÔNG đụng id-space chéo — vd roleplayId trùng learningLessonId
    // của bundle khác), rồi gộp về bundle id để overall = blend đủ 3 tab.
    // Bug 2026-06-22 (điểm Item lesson Home LỆCH điểm tổng kết Results, rõ từ lesson 4 — verify DB
    // user 747fb6e9): 2 chỗ khác Results. (1) GỐC CHÍNH: Home cũ `AVG(COALESCE(final_score,0))` biến
    // utterance NULL-score (bước vocab/grammar KHÔNG có điểm phát âm) thành 0 → lesson 4 có 8/17 row null
    // → kéo LEARNING 87→46; còn Results dùng `avg(finalScore)` BỎ null (=87). → đổi `AVG(final_score)`
    // (SQL AVG tự bỏ null) cho khớp Results. (2) Phụ: Home avg MỌI session, Results chỉ session MỚI NHẤT
    // → gom theo time-gap 10' (= SESSION_GAP_MS session-delta.util) cho khớp tuyệt đối khi học lại.
    // Lesson 1-3 (0 null, 1 session) → giữ nguyên.
    const rows = await this.dataSource.query(
      `
        WITH matched AS (
          SELECT lb."id" AS "lessonId", eh.evaluation_type AS et,
                 eh.final_score AS fs, eh.created_at AS ca
          FROM "lesson_bundle" lb
          JOIN "evaluation_histories" eh ON (
            (eh.evaluation_type = $3 AND eh.lesson_id = lb."learningLessonId")
            OR (eh.evaluation_type = $4 AND eh.lesson_id = lb."speakId")
            OR (eh.evaluation_type = $5 AND eh.lesson_id = lb."roleplayId")
          )
          WHERE eh.user_id = $1 AND lb."id" = ANY($2::int[])
        ),
        gapped AS (
          SELECT "lessonId", et, fs, ca,
                 CASE WHEN ca - LAG(ca) OVER (PARTITION BY "lessonId", et ORDER BY ca)
                      > interval '10 minutes' THEN 1 ELSE 0 END AS new_session
          FROM matched
        ),
        sessioned AS (
          SELECT "lessonId", et, fs,
                 SUM(new_session) OVER (PARTITION BY "lessonId", et ORDER BY ca) AS session_idx
          FROM gapped
        ),
        latest AS (
          SELECT "lessonId", et, MAX(session_idx) AS max_idx
          FROM sessioned GROUP BY "lessonId", et
        )
        SELECT s."lessonId" AS "lessonId", s.et AS "evaluationType",
               AVG(s.fs) AS "avgScore"
        FROM sessioned s
        JOIN latest l ON l."lessonId" = s."lessonId" AND l.et = s.et
                     AND s.session_idx = l.max_idx
        GROUP BY s."lessonId", s.et
      `,
      [
        userId,
        lessonIds,
        EvaluationTypeEnum.LEARNING,
        EvaluationTypeEnum.SPEAK,
        EvaluationTypeEnum.ROLEPLAY,
      ],
    );

    const grouped = new Map<number, Partial<Record<EvaluationTypeEnum, number>>>();
    for (const row of rows as Array<Record<string, unknown>>) {
      const lessonId = Number(row.lessonId ?? 0);
      const evaluationType = String(row.evaluationType ?? '') as EvaluationTypeEnum;
      const avgScore = Number(row.avgScore ?? 0);
      const current = grouped.get(lessonId) ?? {};
      current[evaluationType] = avgScore;
      grouped.set(lessonId, current);
    }

    const result = new Map<number, number>();
    for (const [lessonId, scores] of grouped.entries()) {
      const overallScore = this.avg(
        [
          scores[EvaluationTypeEnum.LEARNING],
          scores[EvaluationTypeEnum.SPEAK],
          scores[EvaluationTypeEnum.ROLEPLAY],
        ],
        true,
      );
      result.set(lessonId, overallScore);
    }

    return result;
  }

  // Get a specific learning entry by ID
  async findOne(id: number): Promise<Learning> {
    const learning = await this.learningRepository.findOneBy({ id });
    if (!learning) {
      throw new NotFoundException(`Learning with ID ${id} not found`);
    }
    return learning;
  }

  // Get a specific lesson by ID with its contents and words
  async findLessonById(id: number): Promise<LearningLesson> {
    const cacheKey = CacheKeyRegistry.learningLesson(id);
    return this.cacheService.remember(cacheKey, CacheTtlRegistry.learningLesson(), async () => {
      const lesson = await this.dataSource.getRepository(LearningLesson).findOne({
        where: { id },
        relations: ['contents', 'contents.words', 'contents.grammarPoints'],
      });

      if (!lesson) {
        throw new NotFoundException(`Lesson with ID ${id} not found`);
      }
      return lesson;
    });
  }

  async findWholeLessonInUnitById(
    id: number,
  ): Promise<{ words: { text: string; ipa: string }[]; speaks: { text: string; ipa: string }[] }> {
    const cacheKey = CacheKeyRegistry.learningUnitDetail(id);
    return this.cacheService.remember(cacheKey, CacheTtlRegistry.learningUnitDetail(), async () => {
      const learningWords = await this.dataSource
        .getRepository(LearningUnit)
        .createQueryBuilder('unit')
        .leftJoin('unit.lessons', 'lesson')
        .leftJoin('lesson.contents', 'content')
        .leftJoin('content.words', 'word')
        .select([
          'unit.id AS "unitId"',
          'count(DISTINCT lesson.id) AS "totalLessons"',
          'word.text AS "text"',
        ])
        .where('unit.id = :id', { id })
        .andWhere('word.id IS NOT NULL')
        .groupBy('unit.id')
        .addGroupBy('word.text')
        .getRawMany();

      const speakWords = await this.dataSource
        .getRepository(LessonBundle)
        .createQueryBuilder('bundle')
        .leftJoin('bundle.speak', 'speak')
        .leftJoin('speak.steps', 'step')
        .leftJoin('step.speakContents', 'content')
        .select(['bundle.unitId AS "unitId"', 'content.content AS "text"'])
        .where('bundle.unitId = :id', { id })
        .andWhere('content.id IS NOT NULL')
        .getRawMany();

      const normalize = (item: { text?: unknown; ipa?: unknown }) => ({
        text: String(item.text ?? ''),
        ipa: Array.isArray(item.ipa) ? item.ipa.join(' ') : String(item.ipa ?? ''),
      });

      const uniqueByKey = (items: Array<{ text?: unknown; ipa?: unknown }>) => {
        const out: { text: string; ipa: string }[] = [];
        const seen = new Set<string>();
        for (const item of items) {
          const normalized = normalize(item);
          if (!normalized.text) continue;
          const key = `${normalized.text}__${normalized.ipa}`;
          if (seen.has(key)) continue;
          seen.add(key);
          out.push(normalized);
        }
        return out;
      };

      return {
        words: uniqueByKey(learningWords),
        speaks: uniqueByKey(speakWords),
      };
    });
  }

  //   async findWholeLessonInUnitById(id: number) {
  //   return await this.dataSource
  //     .getRepository(LearningUnit)
  //     .createQueryBuilder('unit')
  //     .leftJoin('unit.lessons', 'lesson')
  //     .leftJoin('lesson.contents', 'content')
  //     .leftJoin('content.words', 'word')
  //     .select([
  //       'word.id AS "id"',
  //       'word.text AS "text"',
  //       'word.ipa AS "ipa"',
  //     ])
  //     .where('unit.id = :id', { id })
  //     .andWhere('word.id IS NOT NULL')
  //     .distinct(true)
  //     .getRawMany();
  // }
  // Update a specific learning entry by ID
  async update(id: number, updateLearningDto: UpdateLearningDto): Promise<Learning> {
    const learning = await this.findOne(id);
    Object.assign(learning, updateLearningDto);
    return await this.learningRepository.save(learning);
  }

  // Delete a specific learning entry by ID
  async remove(): Promise<void> {
    await this.dataSource.transaction(async (transactionalEntityManager) => {
      try {
        // Delete in reverse dependency order and reset sequences
        await transactionalEntityManager.delete(UserProgressLearningLessonHistory, {});
        await transactionalEntityManager.query(
          'ALTER SEQUENCE user_progress_learning_lesson_history_id_seq RESTART WITH 1;',
        );

        await transactionalEntityManager.delete(UserProgressHistory, {});
        await transactionalEntityManager.query(
          'ALTER SEQUENCE user_progress_history_id_seq RESTART WITH 1;',
        );

        await transactionalEntityManager.delete(LearningWord, {});
        await transactionalEntityManager.query(
          'ALTER SEQUENCE learning_word_id_seq RESTART WITH 1;',
        );

        await transactionalEntityManager.delete(LearningGrammarPoint, {});
        await transactionalEntityManager.query(
          'ALTER SEQUENCE learning_grammar_point_id_seq RESTART WITH 1;',
        );

        // await transactionalEntityManager.delete(LearningLessonQuestion, {});
        // await transactionalEntityManager.query(
        //   'ALTER SEQUENCE learning_lesson_question_id_seq RESTART WITH 1;'
        // );

        await transactionalEntityManager.delete(LearningContent, {});
        await transactionalEntityManager.query(
          'ALTER SEQUENCE learning_content_id_seq RESTART WITH 1;',
        );

        await transactionalEntityManager.delete(LearningLesson, {});
        await transactionalEntityManager.query(
          'ALTER SEQUENCE learning_lesson_id_seq RESTART WITH 1;',
        );

        await transactionalEntityManager.delete(LearningUnit, {});
        await transactionalEntityManager.query(
          'ALTER SEQUENCE learning_unit_id_seq RESTART WITH 1;',
        ); // Fixed sequence name

        await transactionalEntityManager.delete(LearningLevel, {});
        await transactionalEntityManager.query(
          'ALTER SEQUENCE learning_level_id_seq RESTART WITH 1;',
        );
      } catch (error: unknown) {
        throw new BadRequestException(
          `Failed to delete learning data: ${(error as Error).toString()}`,
        );
      }
    });
  }
  // async importData(importData: IImportLearningData): Promise<void> {
  //   await this.dataSource.transaction(async (transactionalEntityManager) => {
  //     try {
  //       for (const levelData of importData.learnings) {
  //         // Check if level exists by name
  //         let level = await transactionalEntityManager.findOne(LearningLevel, {
  //           where: { name: levelData.name },
  //         });
  //         if (!level) {
  //           level = await transactionalEntityManager.save(
  //             transactionalEntityManager.create(LearningLevel, {
  //               name: levelData.name,
  //             })
  //           );
  //         }

  //         for (const unitData of levelData.units) {
  //           // Create new unit
  //           const unit = await transactionalEntityManager.save(
  //             transactionalEntityManager.create(LearningUnit, {
  //               title: unitData.title,
  //               description: unitData.description,
  //               totalLessons: unitData.totalLessons,
  //               level: { id: level.id },
  //             })
  //           );

  //           for (const lessonData of unitData.lessons) {
  //             // Create new lesson
  //             const lesson = await transactionalEntityManager.save(
  //               transactionalEntityManager.create(LearningLesson, {
  //                 title: lessonData.title,
  //                 type: lessonData.type,
  //                 order: lessonData.order,
  //                 completionStatus: lessonData.completionStatus,
  //                 completionPercentage: lessonData.completionPercentage,
  //                 unit: { id: unit.id },
  //               })
  //             );

  //             for (const contentData of lessonData.contents) {
  //               // Create new content
  //               const content = await transactionalEntityManager.save(
  //                 transactionalEntityManager.create(LearningContent, {
  //                   title: contentData.title,
  //                   description: contentData.description,
  //                   prompt: contentData.prompt,
  //                   exerciseWordsCount: contentData.exerciseWordsCount,
  //                   exerciseGrammarCount: contentData.exerciseGrammarCount,
  //                   lectureAvailable: contentData.lectureAvailable,
  //                   practiceAvailable: contentData.practiceAvailable,
  //                   lesson: { id: lesson.id },
  //                 })
  //               );

  //               for (const wordData of contentData.words) {
  //                 // Create new word
  //                 await transactionalEntityManager.save(
  //                   transactionalEntityManager.create(LearningWord, {
  //                     text: wordData.text,
  //                     ipa: wordData.ipa,
  //                     pronunciationAudioUrl: wordData.pronunciationAudioUrl,
  //                     meaning: wordData.meaning,
  //                     content: { id: content.id },
  //                   })
  //                 );
  //               }

  //               for (const grammarPointData of contentData.grammarPoints) {
  //                 // Create new grammar point
  //                 await transactionalEntityManager.save(
  //                   transactionalEntityManager.create(LearningGrammarPoint, {
  //                     grammarPoint: grammarPointData.grammarPoint,
  //                     example: grammarPointData.example,
  //                     content: { id: content.id },
  //                   })
  //                 );
  //               }
  //             }
  //           }
  //         }
  //       }
  //     } catch (error) {
  //       throw new BadRequestException(
  //         `Failed to import data: ${error.message}`
  //       );
  //     }
  //   });
  // }
  // async importData(importData: IRootLearning, nativeLangue: string, language: string): Promise<void> {
  //   console.log("🚀 Starting import process...");
  //   console.log("🌍 Native Language:", nativeLangue);
  //   console.log("🈯 Target Language:", language);

  //   await this.dataSource.transaction(async (transactionalEntityManager) => {
  //     try {
  //       for (const levelData of importData.learnings) {
  //         console.log(`\n📘 Importing Level: ${levelData.name}`);

  //         // Check or create Level
  //         let level = await transactionalEntityManager.findOne(LearningLevel, {
  //           where: { id: levelData.levelId },
  //         });
  //         if (!level) {
  //           level = await transactionalEntityManager.save(
  //             transactionalEntityManager.create(LearningLevel, {
  //               name: levelData.name,
  //             }),
  //           );
  //           console.log(`✅ Created Level: ${level.name} (ID: ${level.id})`);
  //         } else {
  //           console.log(`ℹ️ Level already exists: ${level.name} (ID: ${level.id})`);
  //         }

  //         // Units
  //         for (const unitData of levelData.units) {
  //           console.log(`  📗 Importing Unit: ${unitData.title}`);
  //           // 🔍 Tìm xem unit đã tồn tại chưa
  //           let unit = await transactionalEntityManager.findOne(LearningUnit, {
  //             where: {
  //               id: unitData.unitId,
  //               level: { id: level.id },
  //             },
  //           });
  //           // 🧩 Nếu chưa có -> tạo mới
  //           if (!unit) {
  //             unit = transactionalEntityManager.create(LearningUnit, {
  //               title: unitData.title,
  //               description: unitData.description,
  //               totalLessons: unitData.totalLessons,
  //               level: { id: level.id },
  //             });

  //             await transactionalEntityManager.save(unit);
  //             console.log(`    ✅ Created new unit: ${unitData.title}`);
  //           } else {
  //             console.log(`    ⚠️ Unit already exists, skipping: ${unitData.title}`);
  //           }
  //           // Lessons
  //           for (const lessonData of unitData.lessons) {
  //             console.log(`    📙 Importing Lesson: ${lessonData.title}`);

  //             // Kiểm tra lesson đã tồn tại chưa
  //             let lesson = await transactionalEntityManager.findOne(LearningLesson, {
  //               where: {
  //                 id: lessonData.lessonId,
  //                 unit: { id: unit.id },
  //               },
  //             });

  //             if (!lesson) {
  //               lesson = await transactionalEntityManager.save(
  //                 transactionalEntityManager.create(LearningLesson, {
  //                   title: lessonData.title,
  //                   type: lessonData.type,
  //                   order: lessonData.order,
  //                   nativeLanguage: nativeLangue,
  //                   language,
  //                   unit: { id: unit.id },
  //                 }),
  //               );
  //               console.log(`    ✅ Created Lesson: ${lesson.title} (ID: ${lesson.id})`);
  //             } else {
  //               console.log(`    ⏭️  Lesson already exists: ${lesson.title} (ID: ${lesson.id})`);
  //             }
  //             // Blocks
  //             if (lessonData.blocks?.length) {
  //               console.log(`      🧩 Importing ${lessonData.blocks.length} Block(s)...`);
  //               for (const blockData of lessonData.blocks) {
  //                 // Kiểm tra block đã tồn tại chưa
  //                 let existingBlock = await transactionalEntityManager.findOne(Block, {
  //                   where: {
  //                     title: blockData.title,
  //                     lesson: { id: lesson.id },
  //                   },
  //                 });
  //                 let newBlock: Block;
  //                 if (!existingBlock) {
  //                   newBlock = await transactionalEntityManager.save(
  //                     transactionalEntityManager.create(Block, {
  //                       title: blockData.title,
  //                       type: blockData.type as BlockType,
  //                       order: blockData.order,
  //                       contextConversation: blockData.contextConversation,
  //                       studentRole: blockData.studentRole,
  //                       teacherRole: blockData.teacherRole,
  //                       lesson: { id: lesson.id },
  //                     }),
  //                   );
  //                   console.log(`      ✅ Created Block: ${newBlock.title} (ID: ${newBlock.id})`);
  //                 } else {
  //                   console.log(`      ⏭️  Block already exists: ${existingBlock.title} (ID: ${existingBlock.id})`);
  //                 }
  //                 // Steps
  //                 // if (blockData.steps?.length) {
  //                 //   console.log(`        🪜 Importing ${blockData.steps.length} Step(s)...`);
  //                 //   for (const stepData of blockData.steps) {
  //                 //     // Create and save Step
  //                 //     const newStep = await transactionalEntityManager.save(
  //                 //       transactionalEntityManager.create(Step, {
  //                 //         title: stepData.title,
  //                 //         type: stepData.type as StepType,
  //                 //         order: stepData.order,
  //                 //         word_or_structure: stepData.word_or_structure,
  //                 //         maxAttempts: stepData.maxAttempts,
  //                 //         userAction: stepData.userAction,
  //                 //         audio_name: stepData.audio_name,
  //                 //         audio_link: stepData.audio_link,
  //                 //         block: { id: (existingBlock ? existingBlock.id : newBlock.id) },
  //                 //       }),
  //                 //     );

  //                 //     // Create StepContent with nativeLanguage
  //                 //     await transactionalEntityManager.save(
  //                 //       transactionalEntityManager.create(StepContent, {
  //                 //         language: nativeLangue,
  //                 //         content: stepData.content,
  //                 //         step: { id: newStep.id },
  //                 //         stepId: newStep.id,
  //                 //       }),
  //                 //     );

  //                 //     console.log(`        ✅ Step created: ${stepData.title} with content in ${nativeLangue}`);
  //                 //   }
  //                 // }
  //                 if (blockData.steps?.length) {
  //                   console.log(`        🪜 Importing ${blockData.steps.length} Step(s)...`);

  //                   for (const stepData of blockData.steps) {
  //                     // Tìm Step đã tồn tại theo title trong block hiện tại
  //                     const existingStep = await transactionalEntityManager.findOne(Step, {
  //                       where: {
  //                         title: stepData.title,
  //                         block: { id: existingBlock ? existingBlock.id : newBlock.id },
  //                       },
  //                     });

  //                     let stepId: number;

  //                     if (existingStep) {
  //                       stepId = existingStep.id;
  //                       console.log(`        🔁 Using existing Step: ${stepData.title} (ID: ${stepId})`);
  //                     } else {
  //                       // Tạo Step mới
  //                       const newStep = await transactionalEntityManager.save(
  //                         transactionalEntityManager.create(Step, {
  //                           title: stepData.title,
  //                           type: stepData.type as StepType,
  //                           order: stepData.order,
  //                           word_or_structure: stepData.word_or_structure,
  //                           maxAttempts: stepData.maxAttempts,
  //                           userAction: stepData.userAction,
  //                           audio_name: stepData.audio_name,
  //                           audio_link: stepData.audio_link,
  //                           block: { id: existingBlock ? existingBlock.id : newBlock.id },
  //                         }),
  //                       );

  //                       stepId = newStep.id;
  //                       console.log(`        ✅ Step created: ${stepData.title}`);
  //                     }

  //                     // Kiểm tra StepContent đã có chưa (theo step + language)
  //                     const existingStepContent = await transactionalEntityManager.findOne(StepContent, {
  //                       where: { step: { id: stepId }, language: nativeLangue },
  //                     });

  //                     if (!existingStepContent) {
  //                       await transactionalEntityManager.save(
  //                         transactionalEntityManager.create(StepContent, {
  //                           language: nativeLangue,
  //                           content: stepData.content,
  //                           step: { id: stepId },
  //                           stepId,
  //                         }),
  //                       );
  //                       console.log(`        ✅ StepContent created for "${stepData.title}" (${nativeLangue})`);
  //                     } else {
  //                       console.log(`        ⚠️ StepContent already exists for "${stepData.title}" (${nativeLangue})`);
  //                     }
  //                   }
  //                 }
  //               }
  //             }

  //             // Contents
  //             // if (lessonData.contents?.length) {
  //             //   console.log(`      📚 Importing ${lessonData.contents.length} Content(s)...`);
  //             //   for (const contentData of lessonData.contents) {
  //             //     const content = await transactionalEntityManager.save(
  //             //       transactionalEntityManager.create(LearningContent, {
  //             //         title: contentData.title,
  //             //         description: contentData.description,
  //             //         exerciseWordsCount: contentData.exerciseWordsCount,
  //             //         exerciseGrammarCount: contentData.exerciseGrammarCount,
  //             //         lectureAvailable: contentData.lectureAvailable,
  //             //         practiceAvailable: contentData.practiceAvailable,
  //             //         lesson: { id: lesson.id },
  //             //       }),
  //             //     );
  //             //     console.log(`      ✅ Content created: ${content.title} (ID: ${content.id})`);

  //             //     // Words
  //             //     if (contentData.words?.length) {
  //             //       console.log(`        🔤 Importing ${contentData.words.length} Word(s)...`);
  //             //       for (const wordData of contentData.words) {
  //             //         await transactionalEntityManager.save(
  //             //           transactionalEntityManager.create(LearningWord, {
  //             //             text: wordData.text,
  //             //             ipa: wordData.ipa,
  //             //             pronunciationAudioUrl: wordData.pronunciationAudioUrl,
  //             //             meaning: wordData.meaning,
  //             //             content: { id: content.id },
  //             //           }),
  //             //         );
  //             //         console.log(`        ✅ Word added: ${wordData.text}`);
  //             //       }
  //             //     }

  //             //     // Grammar points
  //             //     if (contentData.grammarPoints?.length) {
  //             //       console.log(`        📖 Importing ${contentData.grammarPoints.length} Grammar Point(s)...`);
  //             //       for (const grammarPointData of contentData.grammarPoints) {
  //             //         await transactionalEntityManager.save(
  //             //           transactionalEntityManager.create(LearningGrammarPoint, {
  //             //             grammarPoint: grammarPointData.grammarPoint,
  //             //             example: grammarPointData.example,
  //             //             content: { id: content.id },
  //             //           }),
  //             //         );
  //             //         console.log(`        ✅ Grammar point added: ${grammarPointData.grammarPoint}`);
  //             //       }
  //             //     }
  //             //   }
  //             // }

  //             // if (lessonData.contents?.length) {
  //             //   console.log(`      📚 Importing ${lessonData.contents.length} Content(s)...`);

  //             //   for (const contentData of lessonData.contents) {
  //             //     // ✅ Kiểm tra xem content đã có trong DB chưa
  //             //     const existingContent = await transactionalEntityManager.findOne(LearningContent, {
  //             //       where: { title: contentData.title, lesson: { id: lesson.id } },
  //             //       relations: ["lesson"],
  //             //     });

  //             //     if (existingContent) {
  //             //       console.log(`      ⚠️ Skipping content "${contentData.title}" — already exists in DB.`);
  //             //       continue;
  //             //     }

  //             //     const content = await transactionalEntityManager.save(
  //             //       transactionalEntityManager.create(LearningContent, {
  //             //         title: contentData.title,
  //             //         description: contentData.description,
  //             //         exerciseWordsCount: contentData.exerciseWordsCount,
  //             //         exerciseGrammarCount: contentData.exerciseGrammarCount,
  //             //         lectureAvailable: contentData.lectureAvailable,
  //             //         practiceAvailable: contentData.practiceAvailable,
  //             //         lesson: { id: lesson.id },
  //             //       }),
  //             //     );
  //             //     console.log(`      ✅ Content created: ${content.title} (ID: ${content.id})`);

  //             //     // Words
  //             //     if (contentData.words?.length) {
  //             //       console.log(`        🔤 Importing ${contentData.words.length} Word(s)...`);
  //             //       for (const wordData of contentData.words) {
  //             //         // ✅ Kiểm tra xem word đã tồn tại chưa
  //             //         const existingWord = await transactionalEntityManager.findOne(LearningWord, {
  //             //           where: { text: wordData.text, content: { id: content.id } },
  //             //           relations: ["content"],
  //             //         });

  //             //         if (existingWord) {
  //             //           console.log(`        ⚠️ Skipping word "${wordData.text}" — already exists in DB.`);
  //             //           continue;
  //             //         }

  //             //         await transactionalEntityManager.save(
  //             //           transactionalEntityManager.create(LearningWord, {
  //             //             text: wordData.text,
  //             //             ipa: wordData.ipa,
  //             //             pronunciationAudioUrl: wordData.pronunciationAudioUrl,
  //             //             meaning: wordData.meaning,
  //             //             content: { id: content.id },
  //             //           }),
  //             //         );
  //             //         console.log(`        ✅ Word added: ${wordData.text}`);
  //             //       }
  //             //     }

  //             //     // Grammar points
  //             //     if (contentData.grammarPoints?.length) {
  //             //       console.log(`        📖 Importing ${contentData.grammarPoints.length} Grammar Point(s)...`);
  //             //       for (const grammarPointData of contentData.grammarPoints) {
  //             //         // ✅ Kiểm tra xem grammar point đã tồn tại chưa
  //             //         const existingGrammar = await transactionalEntityManager.findOne(LearningGrammarPoint, {
  //             //           where: { grammarPoint: grammarPointData.grammarPoint, content: { id: content.id } },
  //             //           relations: ["content"],
  //             //         });

  //             //         if (existingGrammar) {
  //             //           console.log(
  //             //             `        ⚠️ Skipping grammar point "${grammarPointData.grammarPoint}" — already exists in DB.`,
  //             //           );
  //             //           continue;
  //             //         }

  //             //         await transactionalEntityManager.save(
  //             //           transactionalEntityManager.create(LearningGrammarPoint, {
  //             //             grammarPoint: grammarPointData.grammarPoint,
  //             //             example: grammarPointData.example,
  //             //             content: { id: content.id },
  //             //           }),
  //             //         );
  //             //         console.log(`        ✅ Grammar point added: ${grammarPointData.grammarPoint}`);
  //             //       }
  //             //     }
  //             //   }
  //             // }
  //           }
  //         }
  //       }

  //       console.log("\n🎉 Import process completed successfully!");
  //     } catch (error) {
  //       console.error("❌ Failed to import data:");
  //       console.error("🔍 Error message:", error.message);
  //       console.error("📂 Stack trace:", error.stack);
  //       throw new BadRequestException(`Failed to import data: ${error.message}`);
  //     }
  //   });
  // }

  // async importData(
  //   importData: IRootLearning,
  //   nativeLangue: string,
  //   language: string,
  // ): Promise<void> {
  //   await this.dataSource.transaction(async (transactionalEntityManager) => {
  //     try {
  //       for (const levelData of importData.learnings) {
  //         let level = await transactionalEntityManager.findOne(LearningLevel, {
  //           where: { id: levelData.levelId },
  //         });
  //         if (!level) {
  //           level = await transactionalEntityManager.save(
  //             transactionalEntityManager.create(LearningLevel, {
  //               name: levelData.name,
  //             }),
  //           );
  //         } else {
  //           this.logger.debug(`ℹ️ Level already exists: ${level.name} (ID: ${level.id})`);
  //         }

  //         // ✅ Units
  //         for (const unitData of levelData.units) {
  //           this.logger.debug(`  📗 Importing Unit: ${unitData.title}`);

  //           let unit = await transactionalEntityManager.findOne(LearningUnit, {
  //             where: { id: unitData.unitId, level: { id: level.id } },
  //           });

  //           if (!unit) {
  //             unit = await transactionalEntityManager.save(
  //               transactionalEntityManager.create(LearningUnit, {
  //                 title: unitData.title,
  //                 description: unitData.description,
  //                 totalLessons: unitData.totalLessons,
  //                 level: { id: level.id },
  //               }),
  //             );
  //             this.logger.debug(`    ✅ Created Unit: ${unit.title}`);
  //           } else {
  //             this.logger.debug(`    ⚠️ Unit already exists: ${unit.title}`);
  //           }

  //           // ✅ Lessons
  //           for (const lessonData of unitData.lessons) {
  //             this.logger.debug(`    📙 Importing Lesson: ${lessonData.title}`);

  //             let lesson = await transactionalEntityManager.findOne(LearningLesson, {
  //               where: { id: lessonData.lessonId, unit: { id: unit.id } },
  //             });

  //             if (!lesson) {
  //               lesson = await transactionalEntityManager.save(
  //                 transactionalEntityManager.create(LearningLesson, {
  //                   title: lessonData.title,
  //                   type: lessonData.type,
  //                   order: lessonData.order,
  //                   nativeLanguage: nativeLangue,
  //                   language,
  //                   unit: { id: unit.id },
  //                 }),
  //               );
  //               this.logger.debug(`    ✅ Created Lesson: ${lesson.title}`);
  //             } else {
  //               this.logger.debug(`    ⏭️ Lesson already exists: ${lesson.title}`);
  //             }

  //             // ✅ Batch insert Blocks, Steps, StepContents, Contents, Words, GrammarPoints
  //             const blocksToSave: Block[] = [];
  //             const stepsToSave: Step[] = [];
  //             const stepContentsToSave: StepContent[] = [];
  //             // --- Blocks
  //             if (lessonData.blocks?.length) {
  //               for (const blockData of lessonData.blocks) {
  //                 const block = transactionalEntityManager.create(Block, {
  //                   title: blockData.title,
  //                   type: blockData.type as BlockType,
  //                   order: blockData.order,
  //                   contextConversation: blockData.contextConversation,
  //                   studentRole: blockData.studentRole,
  //                   teacherRole: blockData.teacherRole,
  //                   lesson: { id: lesson.id },
  //                 });
  //                 blocksToSave.push(block);
  //               }
  //             }

  //             const savedBlocks = await transactionalEntityManager.save(blocksToSave);

  //             // --- Steps + StepContents
  //             for (let i = 0; i < savedBlocks.length; i++) {
  //               const blockData = lessonData.blocks?.[i];
  //               const block = savedBlocks[i];
  //               if (blockData?.steps?.length) {
  //                 for (const stepData of blockData.steps) {
  //                   const step = transactionalEntityManager.create(Step, {
  //                     title: stepData.title,
  //                     type: stepData.type as StepType,
  //                     order: stepData.order,
  //                     word_or_structure: stepData.word_or_structure,
  //                     maxAttempts: stepData.maxAttempts,
  //                     userAction: stepData.userAction,
  //                     audio_name: stepData.audio_name,
  //                     audio_link: stepData.audio_link,
  //                     block: { id: block.id },
  //                   });
  //                   stepsToSave.push(step);
  //                 }
  //               }
  //             }

  //             const savedSteps = await transactionalEntityManager.save(stepsToSave);

  //             // map stepContent theo step tương ứng
  //             for (let i = 0; i < savedSteps.length; i++) {
  //               const stepData = lessonData.blocks?.flatMap((b) => b.steps || [])?.[i];
  //               if (stepData) {
  //                 const stepContent = transactionalEntityManager.create(StepContent, {
  //                   language: nativeLangue,
  //                   content: stepData.content,
  //                   step: { id: savedSteps[i].id },
  //                   stepId: savedSteps[i].id,
  //                 });
  //                 stepContentsToSave.push(stepContent);
  //               }
  //             }

  //             await transactionalEntityManager.save(stepContentsToSave);

  //             // --- Contents + Words + Grammar
  //             // if (lessonData.contents?.length) {
  //             //   for (const contentData of lessonData.contents) {
  //             //     const content = transactionalEntityManager.create(LearningContent, {
  //             //       title: contentData.title,
  //             //       description: contentData.description,
  //             //       exerciseWordsCount: contentData.exerciseWordsCount,
  //             //       exerciseGrammarCount: contentData.exerciseGrammarCount,
  //             //       lectureAvailable: contentData.lectureAvailable,
  //             //       practiceAvailable: contentData.practiceAvailable,
  //             //       lesson: { id: lesson.id },
  //             //     });
  //             //     contentsToSave.push(content);
  //             //   }

  //             //   const savedContents = await transactionalEntityManager.save(contentsToSave);

  //             //   for (let i = 0; i < savedContents.length; i++) {
  //             //     const contentData = lessonData.contents[i];
  //             //     const content = savedContents[i];

  //             //     if (contentData.words?.length) {
  //             //       for (const wordData of contentData.words) {
  //             //         wordsToSave.push(
  //             //           transactionalEntityManager.create(LearningWord, {
  //             //             text: wordData.text,
  //             //             ipa: wordData.ipa,
  //             //             pronunciationAudioUrl: wordData.pronunciationAudioUrl,
  //             //             meaning: wordData.meaning,
  //             //             content: { id: content.id },
  //             //           }),
  //             //         );
  //             //       }
  //             //     }

  //             //     if (contentData.grammarPoints?.length) {
  //             //       for (const grammarData of contentData.grammarPoints) {
  //             //         grammarToSave.push(
  //             //           transactionalEntityManager.create(LearningGrammarPoint, {
  //             //             grammarPoint: grammarData.grammarPoint,
  //             //             example: grammarData.example,
  //             //             content: { id: content.id },
  //             //           }),
  //             //         );
  //             //       }
  //             //     }
  //             //   }

  //             //   if (wordsToSave.length) await transactionalEntityManager.save(wordsToSave);
  //             //   if (grammarToSave.length) await transactionalEntityManager.save(grammarToSave);
  //             // }

  //             this.logger.debug(`    ✅ Lesson fully imported: ${lesson.title}`);
  //           }
  //         }
  //       }

  //       this.logger.debug('🎉 Import process completed successfully!');
  //     } catch (error: unknown) {
  //       this.logger.error('❌ Failed to import data');
  //       this.logger.error(`🔍 Error message: ${(error as Error).message}`);
  //       this.logger.error(`📂 Stack trace: ${(error as Error).stack}`);
  //       throw new BadRequestException(`Failed to import data: ${(error as Error).message}`);
  //     }
  //   });

  //   await this.cacheInvalidation.invalidateLearningUnitDetail();
  // }

  async upsertStepContents(
    importData: IRootLearning,
    nativeLangue: string,
    language: string,
  ): Promise<void> {
    this.logger.debug('🚀 Starting StepContent upsert process...');
    this.logger.debug(`🌍 Native Language: ${nativeLangue}`);
    this.logger.debug(`🈯 Target Language: ${language}`);
    // Xóa tất cả step_contents của language này trước khi import

    await this.dataSource.transaction(async (transactionalEntityManager) => {
      try {
        await transactionalEntityManager.delete(StepContent, {
          language: nativeLangue,
        });
        this.logger.debug(`🗑️ Deleted old StepContents for language: ${nativeLangue}`);

        const stepContentsData = [];

        for (const levelData of importData.learnings) {
          for (const unitData of levelData.units) {
            for (const lessonData of unitData.lessons) {
              this.logger.debug(`📙 Processing Lesson: ${lessonData.title}`);

              if (lessonData.blocks?.length) {
                for (const blockData of lessonData.blocks) {
                  if (blockData.steps?.length) {
                    for (const stepData of blockData.steps) {
                      if (stepData.order && stepData.content) {
                        stepContentsData.push({
                          stepId: stepData.order,
                          language: nativeLangue,
                          content: stepData.content,
                        });
                      }
                    }
                  }
                }
              }
            }
          }
        }

        const duplicates = stepContentsData.reduce((acc, item, index) => {
          const duplicate = stepContentsData.find(
            (other, otherIndex) =>
              otherIndex !== index &&
              other.stepId === item.stepId &&
              other.language === item.language,
          );

          if (
            duplicate &&
            !acc.some((d) => d.stepId === item.stepId && d.language === item.language)
          ) {
            acc.push({ stepId: item.stepId, language: item.language });
          }

          return acc;
        }, []);

        if (duplicates.length > 0) {
          this.logger.debug('Các stepContentsData bị trùng stepId và language:');
          duplicates.forEach((dup) => {
            const items = stepContentsData.filter(
              (item) => item.stepId === dup.stepId && item.language === dup.language,
            );
            this.logger.debug(`stepId: ${dup.stepId}, language: ${dup.language}`);
            this.logger.debug(`Số lượng trùng: ${items.length}`);
            this.logger.debug(`Chi tiết: ${JSON.stringify(items)}`);
          });
        } else {
          this.logger.debug('Không có stepContentsData nào bị trùng');
        }

        if (stepContentsData.length > 0) {
          const cleanData = stepContentsData.map(({ id: _id, ...rest }) => rest);

          // ✅ RESET sequence trước khi upsert
          await transactionalEntityManager.query(`
          SELECT setval(
            pg_get_serial_sequence('step_contents', 'id'),
            COALESCE((SELECT MAX(id) FROM step_contents), 0) + 1,
            false
          );
        `);

          this.logger.debug('✅ Sequence đã được reset');

          await transactionalEntityManager.upsert(StepContent, cleanData, ['stepId', 'language']);

          this.logger.debug(`✅ Upserted ${cleanData.length} StepContents`);
        } else {
          this.logger.debug('⚠️ No StepContent data to upsert');
        }

        this.logger.debug('🎉 StepContent upsert completed successfully!');
      } catch (error: unknown) {
        this.logger.error('❌ Failed to upsert StepContent');
        this.logger.error(`🔍 Error message: ${(error as Error).message}`);
        this.logger.error(`📂 Stack trace: ${(error as Error).stack}`);
        throw new BadRequestException(`Failed to upsert StepContent: ${(error as Error).message}`);
      }
    });

    await this.cacheInvalidation.invalidateLearningUnitDetail();
  }
}
