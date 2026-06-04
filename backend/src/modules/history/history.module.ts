import { LearningLevel } from '@modules/learning/entities/level.entity';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProgressLearningStatusController } from './controllers/progress-learning.controller';
import { ProgressController } from './controllers/progress.controller';
import { UserProgressLearningLessonHistory } from './entities/history-progress-learning-lesson.entity';
import { UserProgressHistory } from './entities/history-progress-learning.entity';
import { UserProgressLessonHistoryService } from './services/progress-lesson.service';
import { HistoriesLearningPathService } from './services/histories-learning.service';
import { LessonHistorySummary } from './entities/lesson-history.entity';
import { LessonHistoryService } from './services/lesson-history.service';
import { LessonHistoryController } from './controllers/lesson-history.controller';
import { ResumeService } from './services/resume.service';
import { ProgressRoleplayLivekit } from '@modules/role-play-livekit/entities/progress-roleplay-livekit.entity';
import { HistoryRoleplayLivekit } from '@modules/role-play-livekit/entities/history-roleplay-livekit.entity';
import { CoinModule } from '@modules/coin/coin.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      UserProgressHistory,
      UserProgressLearningLessonHistory,
      LearningLevel,
      LessonHistorySummary,
      HistoryRoleplayLivekit,
      ProgressRoleplayLivekit,
    ]),
    CoinModule,
  ],
  controllers: [
    // UserTaskHistoryController,
    ProgressLearningStatusController,
    ProgressController,
    LessonHistoryController,
  ],
  providers: [
    UserProgressLessonHistoryService,
    WinstonLoggerService,
    HistoriesLearningPathService,
    LessonHistoryService,
    ResumeService,
  ],
  exports: [
    UserProgressLessonHistoryService,
    HistoriesLearningPathService,
    LessonHistoryService,
    ResumeService,
  ],
})
export class HistoryModule {}
