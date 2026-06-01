import { Inject } from '@nestjs/common';
import Redis from 'ioredis';
export class RedisCronService {
  constructor(@Inject('REDIS_CLIENT_CRON') private readonly redisClientCron: Redis) {}

  async onModuleInit() {
    const lockKey = 'global:lock';
    await this.initializeLock(lockKey, false); // Mặc định false, không TTL
  }

  async initializeLock(key: string, defaultValue: boolean = false, ttl?: number): Promise<void> {
    const currentValue = await this.getCache<boolean>(key);
    if (currentValue === null) {
      await this.setCache(key, defaultValue, ttl);
    }
  }

  async getCache<T>(key: string): Promise<T | null> {
    const cachedData = await this.redisClientCron.get(key);
    return cachedData ? JSON.parse(cachedData) : null;
  }

  async getListCache<T = any>(key: string, limit = 200): Promise<T[]> {
    const cachedData = await this.redisClientCron.lrange(key, -limit, -1);

    if (!cachedData || cachedData.length === 0) {
      return [];
    }

    return cachedData.map((item) => JSON.parse(item));
  }

  async setCache<T>(key: string, value: T, ttl?: number): Promise<string | null> {
    if (ttl) {
      return this.redisClientCron.set(key, JSON.stringify(value), 'EX', ttl);
    }

    return this.redisClientCron.set(key, JSON.stringify(value));
  }

  async delCache(key: string): Promise<void> {
    await this.redisClientCron.del(key);
  }

  async lrange(key: string, start: number, stop: number): Promise<string[]> {
    return this.redisClientCron.lrange(key, start, stop);
  }

  async ltrim(key: string, start: number, stop: number): Promise<void> {
    await this.redisClientCron.ltrim(key, start, stop);
  }

  async llen(key: string): Promise<number> {
    return this.redisClientCron.llen(key);
  }

  async scanAndProcess(
    pattern: string,
    onBatch: (keys: string[]) => Promise<void>,
    count = 100,
  ): Promise<void> {
    let cursor = '0';

    do {
      const [nextCursor, keys] = await this.redisClientCron.scan(
        cursor,
        'MATCH',
        pattern,
        'COUNT',
        count,
      );

      cursor = nextCursor;

      if (keys.length) {
        await onBatch(keys);
      }
    } while (cursor !== '0');
  }

  parseChatHistoryKey(key: string): {
    userId: string;
    freetalkHistoryId: number;
  } | null {
    const match = key.match(/^chat_history:([^:]+):(\d+)$/);

    if (!match) {
      return null;
    }

    return {
      userId: match[1],
      freetalkHistoryId: Number(match[2]),
    };
  }

  async getRaw(key: string): Promise<string | null> {
    return await this.redisClientCron.get(key);
  }

  async setRaw(key: string, value: string): Promise<void> {
    await this.redisClientCron.set(key, value);
  }

  async getListLength(key: string): Promise<number> {
    return await this.redisClientCron.llen(key);
  }

  async getListRange<T = any>(key: string, start: number, stop: number): Promise<T[]> {
    const items = await this.redisClientCron.lrange(key, start, stop);

    if (!items?.length) {
      return [];
    }

    return items.map((item) => JSON.parse(item));
  }

  async acquireLock(key: string, ttlMs = 30000): Promise<boolean> {
    const result = await this.redisClientCron.set(key, '1', 'PX', ttlMs, 'NX');
    return result === 'OK';
  }

  async releaseLock(key: string): Promise<void> {
    await this.redisClientCron.del(key);
  }
}
