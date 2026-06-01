import { Module } from '@nestjs/common';
import { DetectiveLanguageService } from './services/detective-language.service';

@Module({
  exports: [DetectiveLanguageService],
  providers: [DetectiveLanguageService],
})
export class DetectiveLanguageModule {}
