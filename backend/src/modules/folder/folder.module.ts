import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FolderController } from './controllers/folder.controller';
import { FolderService } from './services/folder.service';
import { User } from '../user/entities/user.entity';
import { AnalysisModule } from '../analysis/analysis.module';
import { Speak } from '../speaks/entities/speak.entity';
import { SpeakStep, SpeakStepContents } from '../speaks/entities/step.entity';
import { EvaluationHistory } from '../evaluation/entities/evalution-history.entity';
import { LearningLevel } from '../learning/entities/level.entity';
import { Profile } from '../profile/entities/profile.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Speak,
      SpeakStep,
      SpeakStepContents,
      User,
      EvaluationHistory,
      LearningLevel,
      Profile,
    ]),
    AnalysisModule,
  ],
  controllers: [FolderController],
  providers: [FolderService],
  exports: [FolderService],
})
export class FolderModule {}
