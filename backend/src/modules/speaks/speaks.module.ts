import { StepContent } from '@modules/step/entities/step.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SpeaksController } from './controllers/speaks.controller';
import { SeedSpeakController } from './controllers/seed-speak.controller';
import { Speak } from './entities/speak.entity';
import { SpeakStep, SpeakStepContents } from './entities/step.entity';
import { SpeaksService } from './services/speaks.service';
import { LearningLevel } from '@modules/learning/entities/level.entity';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { ProgressSpeak } from './entities/progress-speak.entity';
import { HistoryModule } from '@modules/history/history.module';
import { EvaluationHistory } from '@modules/evaluation/entities/evalution-history.entity';
import { SpeakWordHistory } from './entities/speak-word-history.entity';
import { SeedSpeakService } from './services/seed-speak.service';
import { SpeakProgressService } from './services/histories-speak.service';
import { UserModule } from '@modules/user/user.module';
import { LessonBundle } from '@modules/lessons/entities/lesson-bundle.entity';
import { CoinModule } from '@modules/coin/coin.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Speak,
      SpeakStep,
      StepContent,
      LearningLevel,
      ProgressSpeak,
      EvaluationHistory,
      SpeakWordHistory,
      SpeakStepContents,
      LessonBundle,
    ]),
    HistoryModule,
    UserModule,
    CoinModule,
  ],
  exports: [SpeaksService, SpeakProgressService],
  providers: [SpeaksService, SeedSpeakService, WinstonLoggerService, SpeakProgressService],
  controllers: [SpeaksController, SeedSpeakController],
})
export class SpeaksModule {}
