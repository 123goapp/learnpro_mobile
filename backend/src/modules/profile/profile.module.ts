import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserCharacterOwnership } from '../character/entities/user-character-ownership.entity';
import { User } from '../user/entities/user.entity';
import { EvaluationModule } from '@modules/evaluation/evaluation.module';
import { ProfileController } from './controllers/profile.controller';
import { UserModule } from '../user/user.module';
import { LessonsModule } from '../lessons/lessons.module';
import { Profile } from './entities/profile.entity';
import { ProfileService } from './services/profile.service';
import { UserStreak } from '@modules/streak/entities/user-streak.entity';
import { RankModule } from '@modules/rank/rank.module';
import { StreakModule } from '@modules/streak/streak.module';
import { LessonHistorySummary } from '@modules/history/entities/lesson-history.entity';
import { UserProgressHistory } from '@modules/history/entities/history-progress-learning.entity';
import { LearningLesson } from '@modules/learning/entities/lesson.entity';
import { ProgressSpeak } from '@modules/speaks/entities/progress-speak.entity';
import { HistoryRoleplayLivekit } from '@modules/role-play-livekit/entities/history-roleplay-livekit.entity';
import { SupportChatModule } from '@modules/support-chat/support-chat.module';
import { Survey } from '@modules/survey/entities/survey.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Profile,
      User,
      UserCharacterOwnership,
      UserStreak,
      LessonHistorySummary,
      LearningLesson,
      UserProgressHistory,
      ProgressSpeak,
      HistoryRoleplayLivekit,
      Survey,
    ]),
    EvaluationModule,
    RankModule,
    StreakModule,
    UserModule,
    LessonsModule,
    SupportChatModule,
  ],
  controllers: [ProfileController],
  providers: [ProfileService],
  exports: [ProfileService],
})
export class ProfileModule {}
