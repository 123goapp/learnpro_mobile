import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';
import { CacheKeyRegistry } from 'src/common/cache/cache-key.registry';
import { CacheService, StepType } from 'src/common/cache/cache.service';
import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { LessonHistorySummary } from '../entities/lesson-history.entity';
import { LessonPartEnum } from '../enums/lesson-part.enum';
import { ILessonHistorySummary } from '../interfaces/lesson-history.interface';
import {
  LESSON_HISTORY_CACHE_TTL_SECONDS,
  LESSON_HISTORY_PARTS_COUNT,
} from '../const/lesson-history.const';
import { UserProgressHistory } from '../entities/history-progress-learning.entity';
import { ProgressSpeak } from '@modules/speaks/entities/progress-speak.entity';
import { HistoryRoleplayLivekit } from '@modules/role-play-livekit/entities/history-roleplay-livekit.entity';
import { RoleplayTask } from '@modules/role-play-livekit/entities/task-roleplay.entity';

@Injectable()
export class LessonHistoryService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(LessonHistorySummary)
    private readonly summaryRepo: Repository<LessonHistorySummary>,
    private readonly cacheService: CacheService,
    private readonly cacheInvalidation: CacheInvalidationService,
  ) {}

  async getSummary(userId: string, lessonId: number): Promise<ILessonHistorySummary> {
    const cacheKey = CacheKeyRegistry.lessonHistorySummary(userId, lessonId);
    return this.cacheService.remember(cacheKey, LESSON_HISTORY_CACHE_TTL_SECONDS, async () => {
      const computed = await this.computeSummary(userId, lessonId);
      return computed ?? this.buildEmptySummary(userId, lessonId);
    });
  }

  async getList(userId: string, page = 1, limit = 20, order: 'ASC' | 'DESC' = 'DESC') {
    const cacheKey = CacheKeyRegistry.lessonHistoryList({ userId, page, limit, order });
    return this.cacheService.remember(cacheKey, LESSON_HISTORY_CACHE_TTL_SECONDS, async () => {
      const [data, total] = await this.summaryRepo.findAndCount({
        where: { userId },
        order: { updatedAt: order },
        skip: (page - 1) * limit,
        take: limit,
      });

      return {
        data: data.map((item) => this.mapSummary(item)),
        meta: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      };
    });
  }

  async syncFromLearning(userId: string, lessonId: number) {
    return this.recalculateAndUpsert(userId, lessonId, LessonPartEnum.LEARNING);
  }

  async syncFromSpeak(userId: string, lessonId: number) {
    return this.recalculateAndUpsert(userId, lessonId, LessonPartEnum.SPEAK);
  }

  async syncFromRoleplay(userId: string, lessonId: number) {
    return this.recalculateAndUpsert(userId, lessonId, LessonPartEnum.ROLEPLAY);
  }

  private async recalculateAndUpsert(
    userId: string,
    lessonId: number,
    currentPart?: LessonPartEnum,
  ): Promise<ILessonHistorySummary | null> {
    const computed = await this.computeSummary(userId, lessonId, currentPart);

    if (!computed) {
      await this.cacheInvalidation.invalidateLessonHistory(userId, lessonId);
      return null;
    }

    const existing = await this.summaryRepo.findOne({ where: { userId, lessonId } });

    const summary = existing
      ? Object.assign(existing, computed)
      : this.summaryRepo.create(computed);

    const saved = await this.summaryRepo.save(summary);

    await this.cacheInvalidation.invalidateLessonHistory(userId, lessonId);
    await this.cacheInvalidation.invalidateLearning(userId, lessonId);

    return this.mapSummary(saved);
  }

  private async computeSummary(
    userId: string,
    lessonId: number,
    currentPart?: LessonPartEnum,
  ): Promise<ILessonHistorySummary | null> {
    const [learningProgress, speakProgress, roleplayHistory, roleplayTaskCount] = await Promise.all(
      [
        this.dataSource.getRepository(UserProgressHistory).findOne({
          where: { userId, lessonId },
          relations: ['userLearningLessonProgressHistory'],
        }),

        this.dataSource.getRepository(ProgressSpeak).findOne({
          where: { userId, lessonId },
        }),

        this.dataSource.getRepository(HistoryRoleplayLivekit).findOne({
          where: { userId, roleplayId: lessonId },
          // Nếu tasks là relation thì mở dòng này
          // relations: ['tasks'],
        }),

        this.dataSource.getRepository(RoleplayTask).count({
          where: { roleplayId: lessonId },
        }),
      ],
    );

    const hasAnyProgress = !!learningProgress || !!speakProgress || !!roleplayHistory;

    if (!hasAnyProgress) {
      return null;
    }

    const learningHistories = learningProgress?.userLearningLessonProgressHistory ?? [];

    const vocabResults = await Promise.all(
      learningHistories.map(async (message) => {
        const stepMessage = await this.cacheService.getCacheStep(message.step);

        const isDoneVocabulary =
          stepMessage?.type === StepType.VOCABULARY &&
          (message.isCorrect || message.attemptNumber === 3);

        return isDoneVocabulary ? message : null;
      }),
    );

    const vocabDone = vocabResults.filter(Boolean).length;

    const learningPercent = learningProgress?.completionPercentage ?? 0;
    const speakPercent = speakProgress?.completionPercentage ?? 0;

    const completedTasks = roleplayHistory?.tasks?.length ?? 0;

    const roleplayPercent =
      roleplayHistory?.completionStatus === true
        ? 100
        : roleplayTaskCount > 0
          ? Math.round((completedTasks / roleplayTaskCount) * 100)
          : 0;

    const overallPercent = Math.round(
      (learningPercent + speakPercent + roleplayPercent) / LESSON_HISTORY_PARTS_COUNT,
    );

    return {
      userId,
      lessonId,
      currentPart: currentPart ?? null,
      completionPercentage: Math.min(100, Math.max(0, overallPercent)),
      taskDone: completedTasks,
      vocabDone,
    };
  }

  private mapSummary(summary: LessonHistorySummary): ILessonHistorySummary {
    return {
      userId: summary.userId,
      lessonId: summary.lessonId,
      currentPart: summary.currentPart ?? null,
      completionPercentage: summary.completionPercentage ?? 0,
      completionStatus: summary.completionStatus ?? null,
      learningCompletionPercentage: summary.learningCompletionPercentage ?? 0,
      speakCompletionPercentage: summary.speakCompletionPercentage ?? 0,
      roleplayCompletionPercentage: summary.roleplayCompletionPercentage ?? 0,
      createdAt: summary.createdAt,
      updatedAt: summary.updatedAt,
    };
  }

  private buildEmptySummary(userId: string, lessonId: number): ILessonHistorySummary {
    return {
      userId,
      lessonId,
      currentPart: null,
      completionPercentage: 0,
      completionStatus: null,
      learningCompletionPercentage: 0,
      speakCompletionPercentage: 0,
      roleplayCompletionPercentage: 0,
    };
  }
}
