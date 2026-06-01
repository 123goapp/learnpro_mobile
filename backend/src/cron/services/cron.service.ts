import { ConversationService } from '@modules/freetalk/services/histories-freetalk.service';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { Injectable } from '@nestjs/common';
import { RedisCronService } from 'src/redis-cron/redis-cron.service';

@Injectable()
export class CronService {
  constructor(
    private readonly conversationService: ConversationService,
    private readonly redisClientCron: RedisCronService,
    private readonly logger: WinstonLoggerService,
  ) {}

  async savedConversationToDB() {
    this.logger.log('Start saving conversations to DB');

    try {
      const globalLock = await this.redisClientCron.setCache('global:lock', true, 60);
      if (!globalLock) {
        this.logger.warn('Another instance is already processing. Skipping this run.');
        return;
      }

      await this.redisClientCron.scanAndProcess('chat_history:*', async (keys: string[]) => {
        const concurrency = 10;
        for (let i = 0; i < keys.length; i += concurrency) {
          const batchKeys = keys.slice(i, i + concurrency);
          try {
            await this.processKeysWithConcurrency(batchKeys);
          } catch (error: unknown) {
            this.logger.error(`Error processing batch keys`, error.toString());
          }
        }
      });
    } catch (error: unknown) {
      this.logger.error('Error during conversation saving process', error.toString());
      await this.redisClientCron.setCache('global:lock', false, 0);
    }

    this.logger.log('Finished saving conversations to DB');
  }

  private async processKeysWithConcurrency(keys: string[]) {
    const concurrency = 10; // chỉnh tùy server

    for (let i = 0; i < keys.length; i += concurrency) {
      const chunk = keys.slice(i, i + concurrency);

      await Promise.all(chunk.map((key) => this.processSingleUser(key)));
    }
  }

  async processSingleUser(key: string) {
    const userId = Number(key.split(':')[1]);
    const rawData = await this.redisClientCron.lrange(key, 0, 100);
    if (!rawData.length) return;
    const conversations = rawData.map((item) => JSON.parse(item));
    await this.conversationService.savedConversationToRedis(userId, conversations);
    await this.redisClientCron.ltrim(key, rawData.length, -1);
  }
}
