import { Global, Module } from '@nestjs/common';
import { OpenAIService } from './services/openai.service';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { TokenUsageModule } from '@modules/token-usage/token-usage.module';

@Global()
@Module({
  // TokenUsageModule (dependency-free) → OpenAIService records LLM token usage
  // in-process for EVERY backend call that goes through this central wrapper
  // (HANDOFF v3 Nguồn #4). No cycle: TokenUsageModule imports nothing else.
  imports: [TokenUsageModule],
  providers: [OpenAIService, WinstonLoggerService],
  exports: [OpenAIService],
})
export class OpenAIModule {}
