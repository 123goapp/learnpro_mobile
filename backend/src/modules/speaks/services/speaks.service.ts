import { inferFolderItemType } from '@modules/analysis/utils/english-validation';
import { CoinTransactionSource } from '@modules/coin/entities/coin-transaction.entity';
import { CoinService } from '@modules/coin/services/coin.service';
import { EvaluationTypeEnum } from '@modules/evaluation/const/evaluation.const';
import { EvaluationHistory } from '@modules/evaluation/entities/evalution-history.entity';
import { LessonHistoryService } from '@modules/history/services/lesson-history.service';
import { Profile } from '@modules/profile/entities/profile.entity';
import { UserService } from '@modules/user/services/user.service';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';
import { CacheKeyRegistry } from 'src/common/cache/cache-key.registry';
import { CacheTtlRegistry } from 'src/common/cache/cache-ttl.registry';
import { CacheService } from 'src/common/cache/cache.service';
import { FolderItemType } from 'src/common/enums/folder-item-type.enum';
import { Level, resolveLevelDisplayName } from 'src/common/enums/level.enum';
import { DataSource, Repository } from 'typeorm';
import { SpeakDetailQueryDto, SpeakQueryDTO } from '../dto/speak-response.dto';
import { ProgressSpeak } from '../entities/progress-speak.entity';
import { SpeakWordHistory } from '../entities/speak-word-history.entity';
import { Speak, TypeGoalSpeak, TypeSpeak } from '../entities/speak.entity';
import { SpeakStep, SpeakStepContents } from '../entities/step.entity';
import { buildSpeakGoals, resolveSpeakGoalBucket } from './speak-level-goal.util';
import { computeSpeakStats, isLessonInLevelScope } from './speak-stats.util';
import { resolveLessonItemTotal } from './speak-item-count.util';
import { ISpeakProgressSnapshot } from '../interfaces/speak-progress.interface';
import { IRootSpeak } from '../interfaces/speak.interface';

@Injectable()
export class SpeaksService {
  private logger = new Logger(SpeaksService.name);
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(Speak) private readonly speakRepo: Repository<Speak>,
    @InjectRepository(ProgressSpeak)
    private readonly progressRepo: Repository<ProgressSpeak>,
    @InjectRepository(EvaluationHistory)
    private readonly evaluationRepo: Repository<EvaluationHistory>,
    @InjectRepository(SpeakWordHistory)
    private readonly speakWordHistoryRepo: Repository<SpeakWordHistory>,
    @InjectRepository(SpeakStepContents)
    private readonly speakStepContentRepo: Repository<SpeakStepContents>,

    // private readonly logger: WinstonLoggerService,
    private readonly lessonHistoryService: LessonHistoryService,
    private readonly cacheInvalidation: CacheInvalidationService,
    private readonly cacheService: CacheService,
    private readonly userService: UserService,
    private readonly coinService: CoinService,
  ) {}

  async findAll(_query: SpeakQueryDTO) {
    const cacheKey = CacheKeyRegistry.speakList(_query);
    return this.cacheService.remember(cacheKey, CacheTtlRegistry.speakList(), async () => {
      const userId = _query.userId;
      const profile = await this.dataSource.getRepository(Profile).findOne({ where: { userId } });
      const selectedLevel = Number(profile?.level ?? Level.A1);
      const currentLevel = Number(profile?.currentLevel ?? selectedLevel);
      // INVARIANT (§6 2026-06-11): scope theo profile.level (ƯU TIÊN), KHÔNG
      // Math.max với currentLevel — currentLevel có thể STALE (iOS picker chỉ ghi
      // `level`, không ghi currentLevel) → Math.max khiến HẠ level không revert
      // (stats Speak kẹt ở level cao cũ). Fallback currentLevel chỉ khi level vắng.
      const maxLevel =
        Number.isFinite(selectedLevel) && selectedLevel > 0
          ? selectedLevel
          : Number.isFinite(currentLevel) && currentLevel > 0
            ? currentLevel
            : Number(Level.A1);
      const [speaks, progressList, speakHistories] = await Promise.all([
        this.speakRepo
          .createQueryBuilder('speak')
          .leftJoinAndSelect('speak.steps', 'steps')
          .leftJoinAndSelect('steps.speakContents', 'speakContents')
          .leftJoinAndSelect('speak.levelSpeak', 'levelSpeak')
          .where('speak.typeLearning = :speakType', { speakType: TypeSpeak.SPEAK })
          .orWhere('speak.typeLearning = :folderType AND speak.userId = :userId', {
            folderType: TypeSpeak.FOLDER,
            userId,
          })
          .orderBy('levelSpeak.name', 'ASC')
          .addOrderBy('speak.order', 'ASC')
          .addOrderBy('speak.id', 'ASC')
          .getMany(),
        this.progressRepo.find({ where: { userId } }),
        this.evaluationRepo.find({
          where: { userId, evaluationType: EvaluationTypeEnum.SPEAK },
          order: { createdAt: 'DESC' },
        }),
      ]);

      const progressByLesson = new Map<number, ProgressSpeak>();
      for (const p of progressList) {
        progressByLesson.set(p.lessonId, p);
      }

      const speakContentMap = new Map<number, SpeakStepContents>();
      const totalWordsByLesson = new Map<number, number>();
      const totalSentencesByLesson = new Map<number, number>();
      for (const speak of speaks) {
        const lessonId = this.resolveLessonId(speak);
        let wordsCount = 0;
        let sentencesCount = 0;
        for (const step of speak.steps ?? []) {
          for (const content of step.speakContents ?? []) {
            if (content.id !== undefined) {
              speakContentMap.set(content.id, content);
              const t = inferFolderItemType(content.content ?? '');
              if (t === FolderItemType.WORD) {
                wordsCount += 1;
              } else {
                sentencesCount += 1;
              }
            }
          }
        }
        totalWordsByLesson.set(
          lessonId,
          typeof speak.words === 'number' && speak.words > 0 ? speak.words : wordsCount,
        );
        totalSentencesByLesson.set(
          lessonId,
          typeof speak.sentences === 'number' && speak.sentences > 0
            ? speak.sentences
            : sentencesCount,
        );
      }

      // 2026-06-03: the Speak summary ("Tổng cộng / Đã hoàn thành / Còn lại") must
      // count WORDS/ITEMS but ONLY within the lessons the user has unlocked
      // (level in [1, maxLevel]), consistent with the per-lesson completionStatus
      // gate below. Previously it summed ALL six levels and counted learnedWordIds
      // from above-level lessons, so "Đã hoàn thành" was wrong (e.g. an A1 user
      // showed 3 learned from a level-3 lesson against a 1200-item all-levels total).
      const statsLessons = speaks.map((speak) => {
        const sLessonId = this.resolveLessonId(speak);
        return {
          lessonId: sLessonId,
          speakLevel: Number(speak.levelSpeak?.name ?? 0),
          totalItems:
            (totalWordsByLesson.get(sLessonId) ?? 0) + (totalSentencesByLesson.get(sLessonId) ?? 0),
          learnedWordIds: progressByLesson.get(sLessonId)?.learnedWordIds ?? [],
        };
      });
      const inScopeLessonIds = new Set<number>(
        statsLessons
          .filter((l) => isLessonInLevelScope(l.speakLevel, maxLevel))
          .map((l) => l.lessonId),
      );

      const { totalWordsDone, totalWordsCompleted, totalWordsRemaining } = computeSpeakStats(
        statsLessons,
        maxLevel,
      );

      // workedWords is kept for API completeness (the FE only declares it). Scope it
      // to unlocked lessons too so its completionStatus flags stay consistent with
      // the summary above.
      const learnedWordIds = new Set<number>();
      for (const l of statsLessons) {
        if (!inScopeLessonIds.has(l.lessonId)) continue;
        for (const id of l.learnedWordIds ?? []) {
          learnedWordIds.add(id);
        }
      }
      const evaluatedWordIds = new Set<number>();
      for (const h of speakHistories) {
        if (
          typeof h.wordId === 'number' &&
          typeof h.lessonId === 'number' &&
          inScopeLessonIds.has(h.lessonId)
        ) {
          evaluatedWordIds.add(h.wordId);
        }
      }
      const workedWordIds = new Set<number>([...learnedWordIds, ...evaluatedWordIds]);
      const workedWords = Array.from(workedWordIds).map((id) => ({
        wordId: id,
        text: speakContentMap.get(id)?.content ?? null,
        completionStatus: learnedWordIds.has(id),
      }));

      const speaksSummary = speaks.map((speak) => {
        const lessonId = this.resolveLessonId(speak);
        const totalWords = totalWordsByLesson.get(lessonId) ?? 0;
        const totalSentences = totalSentencesByLesson.get(lessonId) ?? 0;
        const progress = progressByLesson.get(lessonId);
        const learnedCount = progress?.learnedWordIds?.length ?? 0;
        const totalItems = totalWords + totalSentences;
        const completionPercentage =
          progress?.completionPercentage ??
          (totalItems > 0 ? Math.round((learnedCount / totalItems) * 100) : 0);
        const speakLevel = Number(speak.levelSpeak?.name ?? 0);
        const completionStatus =
          speakLevel > 0 && speakLevel <= maxLevel
            ? speak.typeLearning === TypeSpeak.FOLDER
              ? true
              : (progress?.completionStatus ?? false)
            : null;

        // 2026-06-03: the iOS Speak screen buckets each lesson into a filter tab by
        // matching its `typeGoal` against a `goals[]` entry (SpeakService.swift:
        // `categoryId: $0.typeGoal`). It does NOT read `levelName`. Product wants
        // the tabs to be LEVELS, so SPEAK lessons surface the English level label
        // (Beginner..Expert) as `typeGoal`; My Vocab folders keep their own bucket.
        // Response-only — the DB `typeGoal`/`typeLevel` columns are untouched.
        const displayLevel = resolveLevelDisplayName(speak.typeLevel, speak.levelSpeak?.name);
        const goalBucket = resolveSpeakGoalBucket({
          typeLearning: speak.typeLearning,
          typeLevel: speak.typeLevel,
          numericLevelName: speak.levelSpeak?.name,
          fallbackTypeGoal: speak.typeGoal,
        });

        return {
          id: speak.id,
          name: speak.title,
          typeGoal: goalBucket,
          order: speak.order,
          totalWords,
          icon: speak.icon ?? null,
          totalSentences,
          // Kept for API completeness (FE ignores it); same English level label.
          levelName: displayLevel,
          progress: {
            completionStatus,
            completion: learnedCount,
            completionPercentage: Math.min(100, Math.max(0, completionPercentage)),
          },
        };
      });

      // Filter tabs = My Vocab + the level labels that ACTUALLY have lessons, in
      // A1->C2 order (only present levels → no dead/empty tabs, "chọn bị trống").
      const goals = buildSpeakGoals(speaksSummary.map((s) => s.typeGoal));

      return {
        goals,
        summary: {
          totalWordsDone,
          totalWordsCompleted,
          totalWordsRemaining,
        },
        workedWords,
        speaks: speaksSummary,
      };
    });
  }

  async getDetail(query: SpeakDetailQueryDto) {
    const cacheKey = CacheKeyRegistry.speakDetail(query.lessonId);
    return this.cacheService.remember(cacheKey, CacheTtlRegistry.speakDetail(), async () => {
      const speak = await this.speakRepo.findOne({
        where: [{ id: query.lessonId }],
        relations: ['steps', 'steps.speakContents'],
      });

      const userCharacter = await this.userService.findSelectedCharacter(query.userId);

      if (!speak) {
        throw new NotFoundException(`Speak lesson not found: ${query.lessonId}`);
      }

      const lessonIds = Array.from(
        new Set([speak.id, this.resolveLessonId(speak)].filter((v) => typeof v === 'number')),
      );

      this.logger.log(`LessonIds: ${lessonIds}`);

      const histories = await this.evaluationRepo
        .createQueryBuilder('h')
        .where('h.userId = :userId', { userId: query.userId })
        .andWhere('h.evaluationType = :type', { type: EvaluationTypeEnum.SPEAK })
        .andWhere('h.lessonId IN (:...lessonIds)', { lessonIds })
        .orderBy('h.createdAt', 'DESC')
        .getMany();

      this.logger.log(`Histories speaks: ${histories}`);

      const latestHistoryByWordId = histories.reduce<Record<string, EvaluationHistory>>(
        (acc, h) => {
          if (h.wordId === null || h.wordId === undefined) return acc;

          const key = String(h.wordId);

          if (!acc[key]) {
            acc[key] = h;
          }

          return acc;
        },
        {},
      );
      return {
        id: speak.id,
        name: speak.title,
        steps: (speak.steps ?? []).map((step) => ({
          ...step,
          speakContents: (step.speakContents ?? []).map((content) => {
            const { voices, ...contentWithoutVoices } = content;
            return {
              ...contentWithoutVoices,
              isEvaluation:
                speak.typeGoal === TypeGoalSpeak.My_Vocab ? true : content.isEvaluation || false,
              ...(speak.typeLearning === TypeSpeak.SPEAK && {
                voiceUrl:
                  voices?.find(
                    (voice) =>
                      voice.voiceName.trim().toLowerCase() ===
                      userCharacter.data.selectedCharacter.name.trim().toLowerCase(),
                  )?.voiceUrl ?? null,
              }),
              evaluationHistories: latestHistoryByWordId[String(content.id)]
                ? [latestHistoryByWordId[String(content.id)]]
                : [],
            };
          }),
        })),
      };
    });
  }

  async seedSpeakFromJson(json: IRootSpeak) {
    return this.dataSource.transaction(async (_manager) => {
      for (const _levelData of json.speaks) {
        // TODO: implement seeding
      }
    });
  }

  async getSpeakProgress(userId: string, lessonId: number): Promise<ISpeakProgressSnapshot> {
    const cacheKey = CacheKeyRegistry.speakProgress(userId, lessonId);
    return this.cacheService.remember(cacheKey, CacheTtlRegistry.historyList(), async () => {
      const progress = await this.progressRepo.findOne({
        where: { userId, lessonId },
      });

      if (!progress) {
        return {
          userId,
          lessonId,
          learnedWordIds: [],
          completionPercentage: 0,
          completionStatus: null,
        };
      }

      const learnedCount = progress.learnedWordIds?.length ?? 0;
      let completionPercentage = progress.completionPercentage ?? 0;
      let completionStatus = progress.completionStatus ?? null;

      if (learnedCount > 0) {
        const total = await this.getTotalWordsForLesson(lessonId);
        const computed = total > 0 ? Math.round((learnedCount / total) * 100) : 0;

        this.logger.log(`Total: ${total}`);
        this.logger.log(`Computed: `, computed);
        if (computed !== completionPercentage) {
          completionPercentage = Math.min(100, computed);
          completionStatus = completionPercentage >= 100;
          progress.completionPercentage = completionPercentage;
          progress.completionStatus = completionStatus;
          await this.progressRepo.save(progress);
        }
      }

      return {
        userId: progress.userId,
        lessonId: progress.lessonId,
        currentWordId: progress.currentWordId ?? undefined,
        latestVoiceWordId: progress.latestVoiceWordId ?? undefined,
        voiceFileUrl: progress.voiceFileUrl ?? undefined,
        voiceFilePath: progress.voiceFilePath ?? undefined,
        learnedWordIds: progress.learnedWordIds ?? [],
        completionPercentage,
        completionStatus,
        updatedAt: progress.updatedAt,
      };
    });
  }

  async saveSpeakPractice(
    userId: string,
    lessonId: number,
    wordId: number,
    voiceFileUrl?: string,
    voiceFilePath?: string,
  ): Promise<ISpeakProgressSnapshot> {
    let progress = await this.progressRepo.findOne({ where: { userId, lessonId } });

    if (!progress) {
      progress = this.progressRepo.create({
        userId,
        lessonId,
        learnedWordIds: [],
        completionPercentage: 0,
        completionStatus: false,
      });
    }

    progress.currentWordId = wordId;
    progress.latestVoiceWordId = wordId;
    if (voiceFileUrl !== undefined) {
      progress.voiceFileUrl = voiceFileUrl;
    }
    if (voiceFilePath !== undefined) {
      progress.voiceFilePath = voiceFilePath;
    }

    if (progress.completionStatus === null) {
      progress.completionStatus = false;
    }

    const saved = await this.progressRepo.save(progress);

    await this.lessonHistoryService.syncFromSpeak(userId, lessonId);
    await this.cacheInvalidation.invalidateSpeakProgress(userId, lessonId);
    await this.cacheInvalidation.invalidateSpeakOverview(userId, lessonId);

    return {
      userId: saved.userId,
      lessonId: saved.lessonId,
      currentWordId: saved.currentWordId ?? undefined,
      latestVoiceWordId: saved.latestVoiceWordId ?? undefined,
      voiceFileUrl: saved.voiceFileUrl ?? undefined,
      voiceFilePath: saved.voiceFilePath ?? undefined,
      learnedWordIds: saved.learnedWordIds ?? [],
      completionPercentage: saved.completionPercentage ?? 0,
      completionStatus: saved.completionStatus ?? null,
      updatedAt: saved.updatedAt,
    };
  }

  async confirmNextWord(
    userId: string,
    lessonId: number,
    wordId: number,
  ): Promise<ISpeakProgressSnapshot> {
    let progress = await this.progressRepo.findOne({ where: { userId, lessonId } });

    this.logger.log(`Progres: ${progress}`);

    if (!progress) {
      progress = this.progressRepo.create({
        userId,
        lessonId,
        learnedWordIds: [],
        completionPercentage: 0,
        completionStatus: false,
      });
    }

    const learnedWordIds = new Set<number>(progress.learnedWordIds ?? []);
    learnedWordIds.add(wordId);

    progress.learnedWordIds = Array.from(learnedWordIds);
    progress.currentWordId = wordId;

    const total = await this.getTotalWordsForLesson(lessonId);
    this.logger.log(`Total items into lesson: ${total}`);
    this.logger.log(`Progress learned Word ids: ${progress.learnedWordIds}`);

    const completionPercentage =
      total > 0 ? Math.round((progress.learnedWordIds.length / total) * 100) : 0;

    progress.completionPercentage = Math.min(100, completionPercentage);
    progress.completionStatus = progress.completionPercentage >= 100 ? true : false;

    const saved = await this.progressRepo.save(progress);
    if (saved.completionPercentage === 100) {
      // ✅ Bug 3: grant the speak-completion reward exactly once per user+lesson.
      // confirmNextWord re-saves at 100% on every subsequent word/replay, so
      // without the idempotency key the +5 reward was re-applied each time.
      // Bug 1: attempt-scoped so a speak reset + re-completion re-grants. The
      // `attempt` survives the reset (the row is UPDATEd, not deleted).
      await this.coinService.applyBySourceOnce(
        userId,
        CoinTransactionSource.COMPLETE_LESSON_SPEAK,
        `complete_speak:${userId}:${lessonId}:a${saved.attempt ?? 1}`,
      );
    }
    await this.speakWordHistoryRepo.save(
      this.speakWordHistoryRepo.create({
        userId,
        lessonId,
        wordId,
        nextWordId: null,
      }),
    );

    await this.lessonHistoryService.syncFromSpeak(userId, lessonId);
    await this.cacheInvalidation.invalidateSpeakProgress(userId, lessonId);
    await this.cacheInvalidation.invalidateSpeakOverview(userId, lessonId);

    return {
      userId: saved.userId,
      lessonId: saved.lessonId,
      currentWordId: saved.currentWordId ?? undefined,
      latestVoiceWordId: saved.latestVoiceWordId ?? undefined,
      voiceFileUrl: saved.voiceFileUrl ?? undefined,
      voiceFilePath: saved.voiceFilePath ?? undefined,
      learnedWordIds: saved.learnedWordIds ?? [],
      completionPercentage: saved.completionPercentage ?? 0,
      completionStatus: saved.completionStatus ?? null,
      updatedAt: saved.updatedAt,
    };
  }

  private async getTotalWordsForLesson(lessonId: number): Promise<number> {
    const speak = await this.speakRepo.findOne({
      where: { id: lessonId },
      relations: ['steps', 'steps.speakContents'],
    });
    if (!speak) return 0;
    // 2026-06-03: count LEARNABLE CONTENT ITEMS (words + sentences), NOT steps.
    // Previously returned `speak.steps.length`, which only matched the real item
    // count because the data stores one content row per step; any other shape made
    // completionPercentage / completionStatus (and the completion coin) wrong.
    return resolveLessonItemTotal(speak);
  }

  async getWordIntoLessonById(lessonId: number, wordId: number): Promise<SpeakStepContents | null> {
    const cacheKey = CacheKeyRegistry.speakWordDetail(lessonId, wordId);
    return this.cacheService.remember(cacheKey, CacheTtlRegistry.speakDetail(), async () => {
      const speak = await this.speakRepo.findOne({
        where: { id: lessonId },
      });
      if (!speak) return null;

      return this.speakStepContentRepo
        .createQueryBuilder('content')
        .innerJoin(SpeakStep, 'step', 'step.id = content.stepId')
        .where('step.speakId = :speakId', { speakId: speak.id })
        .andWhere('content.id = :wordId', { wordId })
        .getOne();
    });
  }

  async updateIsEvaluationWord(wordId: number, lessonId: number) {
    const speak = await this.speakRepo.findOne({
      where: [{ id: lessonId }],
    });
    if (!speak) {
      throw new NotFoundException(`Speak lesson not found: ${lessonId}`);
    }

    const content = await this.speakStepContentRepo
      .createQueryBuilder('content')
      .innerJoin(SpeakStep, 'step', 'step.id = content.stepId')
      .where('step.speakId = :speakId', { speakId: speak.id })
      .andWhere('content.id = :wordId', { wordId })
      .getOne();

    if (!content) {
      throw new NotFoundException(`Speak content not found: ${wordId}`);
    }

    content.isEvaluation = true;
    await this.speakStepContentRepo.save(content);

    await this.cacheService.delByPattern(CacheKeyRegistry.speakDetailPattern());

    return {
      wordId: content.id,
      lessonId: speak.id,
      isEvaluation: content.isEvaluation ?? false,
    };
  }

  private resolveLessonId(speak: Speak): number {
    return speak.id && speak.id > 0 ? speak.id : speak.id;
  }
}
