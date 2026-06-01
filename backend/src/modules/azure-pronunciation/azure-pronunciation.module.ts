import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AzurePronunciationController } from './controllers/azure-pronunciation.controller';
import { AzurePronunciationService } from './services/azure-pronunciation.service';

@Module({
  imports: [ConfigModule],
  controllers: [AzurePronunciationController],
  providers: [AzurePronunciationService],
  exports: [AzurePronunciationService],
})
export class AzurePronunciationModule {}
