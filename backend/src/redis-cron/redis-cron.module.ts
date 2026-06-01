// src/cron/redis-cron.module.ts

import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { RedisCronService } from './redis-cron.service';

export const REDIS_CLIENT_CRON = 'REDIS_CLIENT_CRON';

@Module({
  imports: [ConfigModule],
  providers: [
    WinstonLoggerService,
    RedisCronService,
    {
      provide: REDIS_CLIENT_CRON,
      useFactory: async (configService: ConfigService) => {
        const redisHost = configService.get<string>('REDIS_HOST_CRON');
        const redisPort = Number(configService.get<string>('REDIS_PORT_CRON'));
        const redisPassword = configService.get<string>('REDIS_PASSWORD_CRON');

        if (!redisHost || !redisPort || !redisPassword) {
          throw new Error('Redis Cron configuration is missing');
        }

        const redis = new Redis({
          host: redisHost,
          port: redisPort,
          password: redisPassword,
        });

        redis.on('connect', () => {
          console.warn('Successfully connected to Redis for Cron');
        });

        redis.on('error', (err) => {
          console.error('Redis error for Cron:', err);
        });

        return redis;
      },
      inject: [ConfigService],
    },
  ],
  exports: [REDIS_CLIENT_CRON, RedisCronService],
})
export class RedisCronModule {}
