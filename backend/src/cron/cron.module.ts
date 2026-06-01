import { Module } from '@nestjs/common';
import { CronService } from './services/cron.service';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { FreetalkModule } from '@modules/freetalk/freetalk.module';
import { RedisCronModule } from 'src/redis-cron/redis-cron.module';

@Module({
  imports: [RedisCronModule, FreetalkModule],
  providers: [CronService, WinstonLoggerService],
  exports: [CronService],
})
export class CronModule {}
