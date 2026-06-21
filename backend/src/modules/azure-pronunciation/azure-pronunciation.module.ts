import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TokenUsageModule } from '@modules/token-usage/token-usage.module';
import { AzurePronunciationController } from './controllers/azure-pronunciation.controller';
import { AzurePronunciationService } from './services/azure-pronunciation.service';

@Module({
  // TokenUsageModule → record Azure-pron usage in-process (HANDOFF v3 Nguồn #5)
  imports: [ConfigModule, TokenUsageModule],
  controllers: [AzurePronunciationController],
  providers: [AzurePronunciationService],
  exports: [AzurePronunciationService],
})
export class AzurePronunciationModule {}
