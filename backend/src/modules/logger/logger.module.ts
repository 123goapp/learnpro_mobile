import { Module } from '@nestjs/common';
import { WinstonLoggerService } from './services/logger.service';

@Module({
  providers: [WinstonLoggerService],
  exports: [WinstonLoggerService],
})
export class LoggerModule {}
