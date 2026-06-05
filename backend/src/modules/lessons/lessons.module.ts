import { ChatRoleplayLivekitModule } from '@modules/chat-roleplay-livekit/chat-roleplay-livekit.module';
import { EvaluationHistory } from '@modules/evaluation/entities/evalution-history.entity';
import { EvaluationModule } from '@modules/evaluation/evaluation.module';
import { UserProgressLearningLessonHistory } from '@modules/history/entities/history-progress-learning-lesson.entity';
import { UserProgressHistory } from '@modules/history/entities/history-progress-learning.entity';
import { LessonHistorySummary } from '@modules/history/entities/lesson-history.entity';
import { HistoryModule } from '@modules/history/history.module';
import { LearningLesson } from '@modules/learning/entities/lesson.entity';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { HistoryRoleplayLivekit } from '@modules/role-play-livekit/entities/history-roleplay-livekit.entity';
import { Roleplay } from '@modules/role-play-livekit/entities/roleplay.entity';
import { RoleplayLivekitModule } from '@modules/role-play-livekit/role-play-livekit.module';
import { Speak } from '@modules/speaks/entities/speak.entity';
import { SpeaksModule } from '@modules/speaks/speaks.module';
import { Step } from '@modules/step/entities/step.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CoinModule } from '@modules/coin/coin.module';
import { StreakModule } from '@modules/streak/streak.module';
import { LessonsController } from './controllers/lessons.controller';
import { SeedLessonsController } from './controllers/seed-lessons.controller';
import { LessonBundle } from '@modules/lessons/entities/lesson-bundle.entity';
import { LessonsService } from './services/lessons.service';
import { SeedLessonsService } from './services/seed-lessons.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      LearningLesson,
      Speak,
      Roleplay,
      LessonBundle,
      EvaluationHistory,
      UserProgressLearningLessonHistory,
      UserProgressHistory,
      Step,
      LessonHistorySummary,
      HistoryRoleplayLivekit,
    ]),
    EvaluationModule,
    SpeaksModule,
    RoleplayLivekitModule,
    HistoryModule,
    ChatRoleplayLivekitModule,
    CoinModule,
    StreakModule,
  ],
  controllers: [LessonsController, SeedLessonsController],
  providers: [LessonsService, SeedLessonsService, WinstonLoggerService],
  exports: [LessonsService],
})
export class LessonsModule {}
