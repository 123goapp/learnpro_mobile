import {
  UserProgressLearningLessonHistory,
  UserType,
} from '@modules/history/entities/history-progress-learning-lesson.entity';
import { UserProgressHistory } from '@modules/history/entities/history-progress-learning.entity';
import { UserIntent } from '@modules/history/services/histories-learning.service';
import { LearningLesson } from '@modules/learning/entities/lesson.entity';
import { Profile } from '@modules/profile/entities/profile.entity';
import { Step, StepContent, StepType } from '@modules/step/entities/step.entity';
import { Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import pLimit from 'p-limit';
import { In, Repository } from 'typeorm';
import { CacheKeyRegistry } from './cache-key.registry';
import { CacheService } from './cache.service';

@Injectable()
export class CacheServiceLearning implements OnModuleInit {
  private logger = new Logger(CacheServiceLearning.name);
  private readonly CACHE_TTL = {
    USER: 86400,
    STEP: 2592000,
    STEP_CONTENT: 2592000,
    LESSON_STRUCTURE: 2592000,
    LESSON: 2592000,
    BLOCK: 2592000,
    PROGRESS: 3600,
    SPEAK: 2592000,
  };
  constructor(
    @InjectRepository(Profile) private profileRepo: Repository<Profile>,
    @InjectRepository(Step)
    private stepRepo: Repository<Step>,
    private readonly redisService: CacheService,
    @InjectRepository(StepContent)
    private stepContentRepo: Repository<StepContent>,
    @InjectRepository(UserProgressLearningLessonHistory)
    private messageRepo: Repository<UserProgressLearningLessonHistory>,
    @InjectRepository(UserProgressHistory)
    private userProgressHistory: Repository<UserProgressHistory>,
    @InjectRepository(LearningLesson)
    private lessonRepo: Repository<LearningLesson>,
  ) {}

  async onModuleInit() {
    const startTime = Date.now();
    this.logger.log('🚀 Starting cache warmup...');

    try {
      // ✅ Chạy tuần tự để dễ debug
      // await this.loadCacheGetAllLesson();
      // this.logger.log('✅ Lessons cached');

      // await this.loadCacheGetAllBlock();
      // this.logger.log('✅ Blocks cached');

      // await this.loadCacheGetAllStep();
      // this.logger.log('✅ Steps cached');

      this.logger.log(`✅ Cache warmup completed in ${Date.now() - startTime}ms`);
    } catch (error) {
      // ⚠️ Log nhưng KHÔNG throw - app vẫn chạy được
      this.logger.error(`❌ Cache warmup failed: ${error || error}`);
    }
  }

  private async hasCache(key: string): Promise<boolean> {
    return (await this.redisService.get<unknown>(key)) !== null;
  }

  private async getExistingKeys(keys: string[]): Promise<boolean[]> {
    const cachedValues = await this.redisService.getMany<unknown>(keys);
    return cachedValues.map((value) => value !== null);
  }

  private async incrementCounter(cacheKey: string, ttl: number): Promise<number> {
    const current = (await this.redisService.get<number>(cacheKey)) ?? 0;
    const next = current + 1;
    await this.redisService.set(cacheKey, next, ttl);
    return next;
  }

  // async getCacheUser(userId: string): Promise<User> {
  //   const cacheKey = CacheKeyRegistry.user(userId);
  //   return this.redisService.getOrSet(
  //     cacheKey,
  //     async () => {
  //       const user = await this.user.findOne({
  //         where: { id: userId },
  //         select: [
  //           'id',
  //           'name',
  //           'motherTongue',
  //           'userLevel',
  //           'paymentStatus',
  //           'country',
  //           'deviceType',
  //         ],
  //       });

  //       if (!user) {
  //         throw new NotFoundException(`User ${userId} not exist`);
  //       }

  //       return user;
  //     },
  //     { ttl: this.CACHE_TTL.USER },
  //   );
  // }

  async getCacheStep(stepId: number): Promise<Step> {
    const cacheKey = CacheKeyRegistry.step(stepId);
    return this.redisService.getOrSet(
      cacheKey,
      async () => {
        const step = await this.stepRepo.findOne({
          where: { id: stepId },
          relations: ['block', 'contents'],
        });

        if (!step) {
          throw new NotFoundException(`Step ${stepId} not exist`);
        }
        return step;
      },
      { ttl: this.CACHE_TTL.STEP },
    );
  }

  // async getCacheStepsWithType(lessonId: number, type: StepType): Promise<Step> {
  //   const cacheKey = CacheKeyBuilder.stepWithType(lessonId, type);
  //   return this.redisService.getOrSet(
  //     cacheKey,
  //     async () => {
  //       const steps = await this.stepRepo.find({
  //         where: {
  //           type,
  //         }
  //       })
  //     }
  //   )
  // }

  async getCacheSteps(stepIds: number[]): Promise<Step[]> {
    const cacheKey = CacheKeyRegistry.steps(stepIds);
    return this.redisService.getOrSet(
      cacheKey,
      async () => {
        const steps = await this.stepRepo.find({
          where: { id: In(stepIds) },
          relations: ['block', 'contents'],
        });

        if (!steps || steps.length === 0) {
          throw new NotFoundException(`Content step ${stepIds} no exists`);
        }

        return steps;
      },
      { ttl: this.CACHE_TTL.STEP },
    );
  }

  async getAllStepsInLeson(lessonId: number): Promise<Step[]> {
    const cacheKey = CacheKeyRegistry.stepsInLesson(lessonId);
    return this.redisService.getOrSet(
      cacheKey,
      async () => {
        const steps = await this.stepRepo
          .createQueryBuilder('step')
          .innerJoin('step.block', 'block')
          .where('block.lessonId = :lessonId', { lessonId })
          .getMany();

        if (!steps || steps.length === 0) {
          throw new NotFoundException(`Find all steps in lesson ${lessonId} no exists`);
        }

        return steps;
      },
      { ttl: this.CACHE_TTL.STEP },
    );
  }

  async getCacheLesson(lessonId: number): Promise<LearningLesson> {
    const cacheKey = CacheKeyRegistry.lesson(lessonId);
    return this.redisService.getOrSet(
      cacheKey,
      async () => {
        const lesson = await this.lessonRepo.findOne({
          where: { id: Number(lessonId) },
          select: ['id', 'title', 'type'],
        });

        if (!lesson) {
          throw new NotFoundException(`Lesson ${lessonId} not found`);
        }

        return lesson;
      },
      { ttl: this.CACHE_TTL.LESSON },
    );
  }

  async getCacheLessonWithCondition(lesson: LearningLesson): Promise<LearningLesson> {
    const cacheKey = CacheKeyRegistry.lessonWithCondition(lesson.id);

    return this.redisService.getOrSet(
      cacheKey,
      async () => {
        const lessonCondition = await this.lessonRepo.findOne({
          where: {
            level: lesson.level,
            order: lesson.order + 1,
            isActive: true,
          },
        });

        if (!lessonCondition) {
          throw new NotFoundException(`Lesson with condition ${lesson.id} not found`);
        }

        return lessonCondition;
      },
      { ttl: this.CACHE_TTL.LESSON },
    );
  }

  async getCachedStepContent(stepId: number, language: string): Promise<StepContent | null> {
    const cacheKey = CacheKeyRegistry.stepContent(stepId, language);

    const cached = await this.redisService.get<StepContent>(cacheKey);
    if (cached) return cached;

    const content = await this.stepContentRepo.findOne({
      where: { stepId, language },
    });

    // ✅ Chỉ cache nếu tìm thấy data
    if (content) {
      await this.redisService.set(cacheKey, content, this.CACHE_TTL.STEP_CONTENT);
    }

    return content;
  }

  async getCachedLessonStructure(lessonId: number): Promise<LearningLesson[]> {
    const cacheKey = CacheKeyRegistry.lessonStructure(lessonId);

    return this.redisService.getOrSet(
      cacheKey,
      async () => {
        const blocks = await this.lessonRepo
          .createQueryBuilder('learning')
          .leftJoinAndSelect('learning.steps', 'step')
          .leftJoinAndSelect('step.contents', 'content')
          .where('learning.id = :lessonId', { lessonId })
          .orderBy('learning.order', 'ASC')
          .addOrderBy('step.order', 'ASC')
          .getMany();

        return blocks;
      },
      { ttl: this.CACHE_TTL.LESSON_STRUCTURE },
    );
  }

  async getCacheUsers(userIds: string[]): Promise<Profile[]> {
    const cacheKeys = userIds.map((id) => CacheKeyRegistry.user(id));
    const cacheProfiles = await this.redisService.getMany<Profile>(cacheKeys);

    const missingIndices: number[] = [];
    cacheProfiles.forEach((profile, index) => {
      if (!profile) missingIndices.push(index);
    });

    if (missingIndices.length > 0) {
      const missingIds = missingIndices.map((i) => userIds[i]);

      const dbProfiles = await this.profileRepo.find({
        where: { id: In(missingIds) },
        select: ['id', 'name', 'nativeLanguage', 'countryCode', 'level', 'userId'],
      });

      const cacheUpdates = dbProfiles.map((profile) => ({
        key: CacheKeyRegistry.user(profile.id),
        value: profile,
        ttlSeconds: this.CACHE_TTL.USER,
      }));

      await this.redisService.setMany(cacheUpdates);

      dbProfiles.forEach((profile) => {
        const index = userIds.indexOf(profile.id);
        if (index !== -1) {
          cacheProfiles[index] = profile;
        }
      });
    }

    return cacheProfiles.filter(Boolean) as Profile[];
  }

  /**
   * Invalidate user cache khi user data thay đổi
   * Gọi method này sau khi update user (payment status, level, etc)
   */
  async invalidateUserCache(userId: string): Promise<void> {
    const cacheKey = CacheKeyRegistry.user(userId);
    await this.redisService.del(cacheKey);
    this.logger.log(`🗑️ Invalidated cache for user ${userId}`);
  }

  async invalidateLessonCache(lessonId: number): Promise<void> {
    const pattern = `lesson:${lessonId}`;
    await this.redisService.delByPattern(pattern);
    this.logger.log(`🗑️ Invalidated cache for lesson ${lessonId}`);
  }

  async getValueDefaultOrGetLesson() {
    const cacheKey = CacheKeyRegistry.lessonMode();
    return await this.redisService.get(cacheKey);
  }

  async setValueDefaultOrGetLesson(value: string) {
    const cacheKey = CacheKeyRegistry.lessonMode();
    return await this.redisService.set(cacheKey, value, this.CACHE_TTL.LESSON_STRUCTURE);
  }

  async invalidateStepCache(stepId: number): Promise<void> {
    await Promise.all([
      this.redisService.del(CacheKeyRegistry.step(stepId)),
      this.redisService.delByPattern(CacheKeyRegistry.stepContentPattern(stepId)),
    ]);

    this.logger.log(`🗑️ Invalidated cache for step ${stepId}`);
  }

  async invalidateAllAttempts(
    progressId: number,
    lessonId?: number,
    userId?: string,
  ): Promise<void> {
    const pattern = CacheKeyRegistry.attemptPattern(progressId);
    const patternConversation =
      lessonId && userId
        ? CacheKeyRegistry.conversationAttemptPattern(lessonId, userId)
        : undefined;
    const patternVocabulary =
      lessonId && userId ? CacheKeyRegistry.vocabularyAttemptPattern(lessonId, userId) : undefined;
    await this.redisService.delByPattern(pattern);
    if (patternConversation) {
      await this.redisService.delByPattern(patternConversation);
    }
    if (patternVocabulary) {
      await this.redisService.delByPattern(patternVocabulary);
    }
    if (lessonId && userId) {
      await this.invalidUserIntentCache(lessonId, userId);
    }
    this.logger.log(`🗑️ Invalidated ALL attempts for progress ${progressId}`);
  }

  async invalidAllHistories(progressId: number): Promise<void> {
    const pattern = `history:${progressId}:*`;
    await this.redisService.delByPattern(pattern);
    this.logger.log(`🗑️ Invalidated all histories for progress ${progressId}`);
  }

  // async checkAIRateLimit(userId: number): Promise<void> {
  //   const result = await this.redisService.checkRateLimit(
  //     `ai:${userId}`,
  //     1000000,
  //     3600,
  //   );

  //   if (!result.allowed) {
  //     throw new BadRequestException(
  //       `Rate limit exceeded. Try again in ${Math.ceil((result.resetAt) - Date.now()) / 1000000}s`
  //     );
  //   }

  //   this.logger.log(`AI rate limit: ${result.remaining} remaining for user ${userId}`);
  // }

  async getAttemptCount(progressId: number, stepId: number): Promise<number> {
    const cacheKey = CacheKeyRegistry.attempt(progressId, stepId);

    const cached = await this.redisService.get<number>(cacheKey);
    if (cached !== null) return cached;

    const count = await this.messageRepo.count({
      where: {
        userProgressHistoryId: progressId,
        step: stepId,
        userType: UserType.USER,
      },
    });

    await this.redisService.set(cacheKey, count, 300);

    return count;
  }

  async getAttemptConversationCount(
    lessonId: number,
    userId: string,
    type: StepType,
  ): Promise<number> {
    const cacheKey = CacheKeyRegistry.conversationAttempt(lessonId, userId, type);
    const cached = await this.redisService.get<number>(cacheKey);
    if (cached !== null) return cached;
    return 0;
  }

  async incrementConversationAttemptCount(
    lessonId: number,
    userId: string,
    type: StepType,
  ): Promise<number> {
    const cacheKey = CacheKeyRegistry.conversationAttempt(lessonId, userId, type);
    return this.incrementCounter(cacheKey, this.CACHE_TTL.LESSON);
  }

  async getVocabularyAttemptCount(
    lessonId: number,
    userId: string,
    type: StepType,
    word: string,
  ): Promise<number> {
    const cacheKey = CacheKeyRegistry.vocabularyAttempt(lessonId, userId, type, word);
    const cached = await this.redisService.get<number>(cacheKey);
    if (cached !== null) return cached;
    return 0;
  }

  async invalidAttemptCount(
    lessonId: number,
    userId: string,
    type: StepType,
    word: string,
  ): Promise<void> {
    const cacheKey = CacheKeyRegistry.vocabularyAttempt(lessonId, userId, type, word);
    await this.redisService.del(cacheKey);
  }

  async invalidAttemptCountConversation(
    lessonId: number,
    userId: string,
    type: StepType,
  ): Promise<void> {
    const cacheKey = CacheKeyRegistry.conversationAttempt(lessonId, userId, type);
    await this.redisService.del(cacheKey);
  }

  async incrementVocabularyAttemptCount(
    lessonId: number,
    userId: string,
    type: StepType,
    word: string,
  ): Promise<number> {
    const cacheKey = CacheKeyRegistry.vocabularyAttempt(lessonId, userId, type, word);
    return this.incrementCounter(cacheKey, this.CACHE_TTL.LESSON);
  }

  async getStatusStepHistories(
    progressId: number,
    userId: string,
    lessonId: number,
    stepId: number,
  ): Promise<boolean> {
    const cacheKey = CacheKeyRegistry.stepStatus(progressId, userId, lessonId, stepId);
    const cached = await this.redisService.get<boolean>(cacheKey);
    if (cached !== null) return cached;
    const latestAttempt = (
      await this.messageRepo.find({
        where: {
          userProgressHistoryId: progressId,
          step: stepId,
          userType: UserType.USER,
        },
      })
    ).slice(-1)[0];
    const hasAttempt = Boolean(latestAttempt);
    await this.redisService.set(cacheKey, hasAttempt, 300);
    return hasAttempt;
  }

  async setStatusStepHistories(
    progressId: number,
    userId: string,
    lessonId: number,
    stepId: number,
    status: boolean,
  ): Promise<void> {
    const cacheKey = CacheKeyRegistry.stepStatus(progressId, userId, lessonId, stepId);
    await this.redisService.set(cacheKey, status, 300);
  }

  async incrementAttemptCount(progressId: number, stepId: number): Promise<number> {
    const cacheKey = CacheKeyRegistry.attempt(progressId, stepId);
    return this.incrementCounter(cacheKey, 300);
  }

  async getCachedHistory(progressId: number, stepId: number) {
    const cacheKey = CacheKeyRegistry.stepHistory(progressId, stepId);

    const cached = await this.redisService.get(cacheKey);
    if (cached) return cached;

    // Query DB
    const history = await this.messageRepo.findOne({
      where: {
        userProgressHistoryId: progressId,
        step: stepId,
        userType: UserType.USER,
      },
      order: { createdAt: 'DESC' },
    });

    if (history) {
      await this.redisService.set(cacheKey, history, 300); // 5 mins
    }

    return history;
  }

  async loadCacheGetAllLesson(): Promise<void> {
    const lessons = await this.lessonRepo.find({});
    const tasks = [];
    for (const lesson of lessons) {
      const lessonKey = CacheKeyRegistry.lesson(lesson.id);
      const stepsKey = CacheKeyRegistry.stepsInLesson(lesson.id);
      const blockLessonStructureKey = CacheKeyRegistry.lessonStructure(lesson.id);
      // ✅ Chỉ load nếu chưa có cache
      const [, , blockLessonStructureExists] = await Promise.all([
        this.hasCache(lessonKey),
        this.hasCache(stepsKey),
        this.hasCache(blockLessonStructureKey),
      ]);
      // await this.redisService.delByPattern(blockLessonStructureKey);

      // if (!lessonExists) tasks.push(this.getCacheLesson(lesson.id));
      // if (!stepsExist) tasks.push(this.getAllStepsInLeson(lesson.id));
      if (!blockLessonStructureExists) tasks.push(this.getCachedLessonStructure(lesson.id));
    }
    await Promise.all(tasks);
  }

  async getCachedAIResponseWithStep(
    lessonId: number,
    userId: string,
    stepId: number,
  ): Promise<string> {
    const cacheKey = CacheKeyRegistry.aiResponse(lessonId, userId, stepId);
    return this.redisService.get(cacheKey);
  }

  async cachedAIResponseWithStep(
    lessonId: number,
    userId: string,
    stepId: number,
    aiResponse: string,
  ) {
    const cacheKey = CacheKeyRegistry.aiResponse(lessonId, userId, stepId);
    return this.redisService.set(cacheKey, aiResponse, this.CACHE_TTL.LESSON_STRUCTURE);
  }

  async loadCacheGetAllStep(): Promise<void> {
    const steps = await this.stepRepo.find({});
    const languages = ['en', 'vi', 'ar', 'es', 'fr', 'ja', 'fa'];

    const limit = pLimit(20);

    const chunkSize = 50;
    for (let i = 0; i < steps.length; i += chunkSize) {
      const chunk = steps.slice(i, i + chunkSize);

      const allKeys = chunk.flatMap((s) => [
        CacheKeyRegistry.step(s.id),
        ...languages.map((lang) => CacheKeyRegistry.stepContent(s.id, lang)),
      ]);

      const existingKeys = await this.getExistingKeys(allKeys);

      const tasksToLoad = [];
      chunk.forEach((step, stepIdx) => {
        const baseIdx = stepIdx * (languages.length + 1);

        if (!existingKeys[baseIdx]) {
          // ✅ Wrap trong limit()
          tasksToLoad.push(limit(() => this.getCacheStep(step.id)));
        }

        languages.forEach((lang, langIdx) => {
          if (!existingKeys[baseIdx + 1 + langIdx]) {
            tasksToLoad.push(limit(() => this.getCachedStepContent(step.id, lang)));
          }
        });
      });

      await Promise.all(tasksToLoad);
      await new Promise((resolve) => setTimeout(resolve, 50));
      this.logger.log(
        `✅ Loaded chunk ${Math.floor(i / chunkSize) + 1}/${Math.ceil(steps.length / chunkSize)}`,
      );
    }
  }

  async saveWordsOrStructureInLesson(
    lessonId: number,
    filteredSteps?: { block: LearningLesson; step: Step }[],
  ) {
    const cacheKey = CacheKeyRegistry.lessonWordsOrStructure(lessonId);
    const cached = await this.redisService.get<string[]>(cacheKey);
    if (cached) {
      return cached;
    }

    if (!filteredSteps) {
      return [];
    }

    const words = filteredSteps
      .map(({ step }) => step.word_or_structure)
      .filter((word): word is string => typeof word === 'string' && word.trim().length > 0);

    await this.redisService.set(cacheKey, words, this.CACHE_TTL.LESSON);
    return words;
  }

  async getUserIntentWith(lessonId: number, userId: string): Promise<UserIntent | null> {
    const cacheKey = CacheKeyRegistry.userIntent(lessonId, userId);
    const intent = await this.redisService.get<UserIntent>(cacheKey);
    return intent;
  }

  async setUserIntentWith(
    lessonId: number,
    userId: string,
    userIntent: UserIntent | null,
  ): Promise<void> {
    const cacheKey = CacheKeyRegistry.userIntent(lessonId, userId);
    await this.redisService.set(cacheKey, userIntent, this.CACHE_TTL.LESSON);
  }

  async invalidUserIntentCache(lessonId: number, userId: string) {
    const cacheKey = CacheKeyRegistry.userIntent(lessonId, userId);
    await this.redisService.del(cacheKey);
  }

  private getPendingCorrectnessKey(lessonId: number, userId: string, stepId: number): string {
    return CacheKeyRegistry.pendingCorrectness(lessonId, userId, stepId);
  }

  async setPendingCorrectness(
    lessonId: number,
    userId: string,
    stepId: number,
    isCorrect: boolean | null,
  ): Promise<void> {
    const key = this.getPendingCorrectnessKey(lessonId, userId, stepId);
    await this.redisService.set(key, isCorrect, 300);
  }

  async getPendingCorrectness(
    lessonId: number,
    userId: string,
    stepId: number,
  ): Promise<boolean | null | undefined> {
    const key = this.getPendingCorrectnessKey(lessonId, userId, stepId);
    const val = await this.redisService.get<boolean | null>(key);
    if (val === undefined || val === null) return undefined;
    return val;
  }

  async clearPendingCorrectness(lessonId: number, userId: string, stepId: number): Promise<void> {
    const key = this.getPendingCorrectnessKey(lessonId, userId, stepId);
    await this.redisService.del(key);
  }
}
