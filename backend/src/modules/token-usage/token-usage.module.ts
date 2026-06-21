import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { InternalTokenUsageController } from './controllers/internal-token-usage.controller';
import { AiTokenUsage } from './entities/ai-token-usage.entity';
import { TokenUsageService } from './services/token-usage.service';

/**
 * Isolated module for AI token/usage telemetry written by the LiveKit agents.
 * Mirrors the internal-evaluation pattern: one internal POST endpoint guarded
 * by `InternalAgentGuard`. No dependency on other feature modules → safe to
 * add to AppModule without cycles.
 */
@Module({
  imports: [TypeOrmModule.forFeature([AiTokenUsage])],
  controllers: [InternalTokenUsageController],
  providers: [TokenUsageService],
  exports: [TokenUsageService],
})
export class TokenUsageModule {}
