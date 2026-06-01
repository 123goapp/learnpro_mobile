import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LearningService } from './services/learning.service';
import { LearningController } from './learning.controller';
import { Learning } from './entities/learning.entity';
import { LearningContent } from './entities/content.entity';
import { LearningLevel } from './entities/level.entity';
import { LearningUnit } from './entities/unit.entity';
import { LearningLesson } from './entities/lesson.entity';
import { LearningWord } from './entities/word.entity';
import { LearningGrammarPoint } from './entities/grammar-point.entity';
import { AuthModule } from '@modules/auth/auth.module';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { UserProgressHistory } from '@modules/history/entities/history-progress-learning.entity';
import { HistoryModule } from '@modules/history/history.module';
import { HintLearningService } from './services/hint.service';
import { CoinModule } from '@modules/coin/coin.module';
import { Profile } from '@modules/profile/entities/profile.entity';
import { UserModule } from '@modules/user/user.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Learning,
      LearningContent,
      LearningLevel,
      LearningUnit,
      LearningLesson,
      LearningWord,
      LearningGrammarPoint,
      UserProgressHistory,
      Profile,
    ]),
    AuthModule,
    CoinModule,
    HistoryModule,
    HistoryModule,
    UserModule,
  ],
  controllers: [LearningController],
  providers: [LearningService, WinstonLoggerService, HintLearningService],
  exports: [LearningService, HintLearningService],
})
export class LearningModule {}
