import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import Redis from 'ioredis';
import { CacheStore } from './cache.interface';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { CacheLockService } from './cache-lock.service';

export enum StepType {
  GREETING = 'greeting',
  VOCABULARY = 'vocabulary',
  CONVERSATION = 'conversation',
  BLANK = 'blank',
  GRAMMAR = 'grammar',
}
export enum BlockType {
  WARMUP = 1,
  PRESENT_PRACTISE = 2,
  PRODUCTION = 3,
  WRAPUP = 4,
}
export interface StepMetadata {
  stepId?: number;
  stepType?: StepType;
  word?: string;
  blockType?: number;
  subTaskOrder?: number;
  progressPercentage: number;
  lessonCompleted: boolean;
  lessonId?: number;
  userId?: string;
  userAction: boolean;
  detectedLanguage?: string;
  isEvaluation?: boolean;
}
export interface CachedStep {
  word_or_structure?: string;
  id?: number;
  type?: StepType;
  userAction?: boolean;
}

export interface CacheOptions {
  ttl?: number;
  prefix?: string;
}

export interface CachedUserIntent {
  intent: string;
  quality?: string;
  word?: string;
  targetStepType?: string;
  isCorrect?: boolean;
}

@Injectable()
export class CacheService implements CacheStore {
  constructor(
    @Inject('REDIS_CLIENT') private readonly redis: Redis,
    private readonly logger: WinstonLoggerService,
    private readonly cacheLock: CacheLockService,
  ) {}

  private static lessonWordsKey(lessonId: number) {
    return `lesson:${lessonId}:words_or_structure`;
  }

  private static lessonStepsKey(lessonId: number) {
    return `lesson:${lessonId}:steps`;
  }

  private static stepKey(stepId: number) {
    return `step:${stepId}`;
  }

  private static pendingCorrectKey(lessonId: number, userId: string, stepId: number) {
    return `lesson:${lessonId}:user:${userId}:step:${stepId}:pending_correct`;
  }

  private static aiResponseKey(lessonId: number, userId: string, stepId: number) {
    return `lesson:${lessonId}:user:${userId}:step:${stepId}:ai_response`;
  }

  private static attemptCountKey(progressId: number, stepId: number) {
    return `progress:${progressId}:step:${stepId}:attempts`;
  }

  private static conversationAttemptKey(lessonId: number, userId: string) {
    return `lesson:${lessonId}:user:${userId}:conversation_attempts`;
  }

  private static vocabAttemptKey(lessonId: number, userId: string, type: StepType, word: string) {
    return `lesson:${lessonId}:user:${userId}:type:${type}:word:${word}:attempts`;
  }

  private static userIntentKey(lessonId: number, userId: string) {
    return `lesson:${lessonId}:user:${userId}:intent`;
  }

  async get<T>(key: string): Promise<T | null> {
    const data = await this.redis.get(key);
    return data ? (JSON.parse(data) as T) : null;
  }

  async getMany<T>(keys: string[]): Promise<(T | null)[]> {
    if (keys.length === 0) return [];
    const data = await this.redis.mget(...keys);
    return data.map((value) => (value ? (JSON.parse(value) as T) : null));
  }

  async set<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds && ttlSeconds > 0) {
      await this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
      return;
    }
    await this.redis.set(key, JSON.stringify(value));
  }

  async setMany<T>(entries: Array<{ key: string; value: T; ttlSeconds?: number }>): Promise<void> {
    if (entries.length === 0) return;
    const pipeline = this.redis.pipeline();
    for (const entry of entries) {
      if (entry.ttlSeconds && entry.ttlSeconds > 0) {
        pipeline.set(entry.key, JSON.stringify(entry.value), 'EX', entry.ttlSeconds);
      } else {
        pipeline.set(entry.key, JSON.stringify(entry.value));
      }
    }
    await pipeline.exec();
  }

  async del(key: string): Promise<void> {
    await this.redis.del(key);
  }

  async delMany(keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    await this.redis.del(...keys);
  }

  async delByPattern(pattern: string): Promise<void> {
    let cursor = '0';
    const keys: string[] = [];
    do {
      const [nextCursor, batch] = await this.redis.scan(cursor, 'MATCH', pattern, 'COUNT', 200);
      cursor = nextCursor;
      keys.push(...batch);
    } while (cursor !== '0');

    if (keys.length > 0) {
      await this.redis.del(...keys);
    }
  }

  async remember<T>(key: string, ttlSeconds: number, resolver: () => Promise<T>): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }

    const value = await resolver();
    if (value !== undefined && value !== null) {
      await this.set(key, value, ttlSeconds);
    }
    return value;
  }

  async rememberWithLock<T>(
    key: string,
    ttlSeconds: number,
    lockTtlSeconds: number,
    resolver: () => Promise<T>,
  ): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }

    const locked = await this.cacheLock.acquire(key, lockTtlSeconds);
    if (!locked) {
      // another worker is recomputing, fallback to direct resolver
      return resolver();
    }

    try {
      const value = await resolver();
      if (value !== undefined && value !== null) {
        await this.set(key, value, ttlSeconds);
      }
      return value;
    } finally {
      await this.cacheLock.release(key);
    }
  }

  async incrementAttemptCount(progressId: number, stepId: number): Promise<number> {
    const key = CacheService.attemptCountKey(progressId, stepId);
    return this.redis.incr(key);
  }

  async incrementConversationAttemptCount(
    lessonId: number,
    userId: string,
    _type: StepType,
  ): Promise<number> {
    const key = CacheService.conversationAttemptKey(lessonId, userId);
    return this.redis.incr(key);
  }

  async getAttemptConversationCount(
    lessonId: number,
    userId: string,
    _type: StepType,
  ): Promise<number> {
    const raw = await this.redis.get(CacheService.conversationAttemptKey(lessonId, userId));
    return raw ? Number(raw) : 0;
  }

  async incrementVocabularyAttemptCount(
    lessonId: number,
    userId: string,
    type: StepType,
    word: string,
  ): Promise<number> {
    const key = CacheService.vocabAttemptKey(lessonId, userId, type, word);
    return this.redis.incr(key);
  }

  async invalidAttemptCount(
    lessonId: number,
    userId: string,
    type: StepType,
    word?: string,
  ): Promise<void> {
    if (!word) {
      return;
    }
    await this.redis.del(CacheService.vocabAttemptKey(lessonId, userId, type, word));
  }

  async invalidAttemptCountConversation(
    lessonId: number,
    userId: string,
    _type: StepType,
  ): Promise<void> {
    await this.redis.del(CacheService.conversationAttemptKey(lessonId, userId));
  }

  async setPendingCorrectness(
    lessonId: number,
    userId: string,
    stepId: number,
    isCorrect: boolean,
  ): Promise<void> {
    await this.set(CacheService.pendingCorrectKey(lessonId, userId, stepId), isCorrect);
  }

  async getPendingCorrectness(
    lessonId: number,
    userId: string,
    stepId: number,
  ): Promise<boolean | null> {
    return this.get<boolean>(CacheService.pendingCorrectKey(lessonId, userId, stepId));
  }

  async clearPendingCorrectness(lessonId: number, userId: string, stepId: number): Promise<void> {
    await this.del(CacheService.pendingCorrectKey(lessonId, userId, stepId));
  }

  async setUserIntentWith(lessonId: number, userId: string, intent: CachedUserIntent | null) {
    console.log('userITentn : ', intent);
    if (!intent) {
      return;
    }
    await this.set(CacheService.userIntentKey(lessonId, userId), intent);
  }

  async cachedAIResponseWithStep(
    lessonId: number,
    userId: string,
    stepId: number,
    response: string,
  ): Promise<void> {
    await this.set(CacheService.aiResponseKey(lessonId, userId, stepId), response);
  }

  async getCachedAIResponseWithStep(
    lessonId: number,
    userId: string,
    stepId: number,
  ): Promise<string | null> {
    return this.get<string>(CacheService.aiResponseKey(lessonId, userId, stepId));
  }

  async getCacheStep(stepId: number): Promise<CachedStep> {
    const cached = await this.get<CachedStep>(CacheService.stepKey(stepId));
    if (cached) {
      return cached;
    }
    return { userAction: false };
  }

  async saveWordsOrStructureInLesson(lessonId: number): Promise<string[]> {
    const cached = await this.get<string[]>(CacheService.lessonWordsKey(lessonId));
    return cached ?? [];
  }

  async getAllStepsInLeson(lessonId: number): Promise<CachedStep[]> {
    const cached = await this.get<CachedStep[]>(CacheService.lessonStepsKey(lessonId));
    return cached ?? [];
  }

  async invalidateAllAttempts(progressId: number, lessonId: number, userId: string): Promise<void> {
    await this.delByPattern(`progress:${progressId}:step:*:attempts`);
    await this.delByPattern(`lesson:${lessonId}:user:${userId}:step:*:pending_correct`);
    await this.delByPattern(`lesson:${lessonId}:user:${userId}:step:*:ai_response`);
    await this.delByPattern(`lesson:${lessonId}:user:${userId}:*attempts`);
  }

  private async refreshCache<T>(
    key: string,
    fetchFn: () => Promise<T>,
    ttl?: number,
  ): Promise<void> {
    const data = await fetchFn();
    await this.set(key, data, ttl);
  }

  async ttl(key: string): Promise<number> {
    try {
      return await this.redis.ttl(key);
    } catch (error: unknown) {
      this.logger.error(`Redis TTL error for key ${key}:`, (error as Error).message);
      return -1;
    }
  }

  async getOrSet<T>(
    key: string,
    fetchFn: () => Promise<T>,
    options: CacheOptions = {},
  ): Promise<T> {
    try {
      const cached = await this.get<T>(key);
      if (cached !== null && cached !== undefined) {
        const ttl = await this.ttl(key);
        if (options.ttl && ttl > 0 && ttl < options.ttl * 0.2) {
          this.refreshCache(key, fetchFn, options.ttl).catch((err) =>
            this.logger.error(`Background refresh failed for ${key}:`, err.stack || err),
          );
        }
        return cached;
      }

      const data = await fetchFn();

      console.log('Data cached: ', data);
      // ✅ Không cache null/undefined
      if (data !== null && data !== undefined) {
        console.log('Xuong day khong');
        await this.set(key, data, options.ttl);
      }

      return data;
    } catch (error) {
      try {
        return await fetchFn();
      } catch (fallbackError: unknown) {
        if (fallbackError instanceof NotFoundException) {
          this.logger.warn(`Fallback fetchFn returned not found for ${key}`);
          throw fallbackError;
        }
        const errorMessage =
          fallbackError instanceof Error
            ? fallbackError.stack || fallbackError.message
            : String(fallbackError);
        this.logger.error(`Fallback fetchFn also failed for ${key}:`, errorMessage);
        throw fallbackError;
      }
    }
  }
}
