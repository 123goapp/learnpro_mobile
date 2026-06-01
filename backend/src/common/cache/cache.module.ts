import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { Global, Module } from '@nestjs/common';
import { CacheInvalidationService } from './cache-invalidation.service';
import { CacheService } from './cache.service';
import { CacheLockService } from './cache-lock.service';

@Global()
@Module({
  providers: [CacheService, CacheInvalidationService, CacheLockService, WinstonLoggerService],
  exports: [CacheService, CacheInvalidationService, CacheLockService],
})
export class CacheModule {}
