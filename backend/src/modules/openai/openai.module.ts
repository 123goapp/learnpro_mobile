import { Global, Module } from '@nestjs/common';
import { OpenAIService } from './services/openai.service';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';

@Global()
@Module({
  providers: [OpenAIService, WinstonLoggerService],
  exports: [OpenAIService],
})
export class OpenAIModule {}
