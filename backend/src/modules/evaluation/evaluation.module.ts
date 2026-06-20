import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AzurePronunciationModule } from '@modules/azure-pronunciation/azure-pronunciation.module';
import { EvaluationController } from './controllers/evaluation.controller';
import { InternalEvaluationController } from './controllers/internal-evaluation.controller';
import { LessonEvaluationSummary } from './entities/lesson-evaluation-summary.entity';
import { UserEvaluationSummary } from './entities/user-evaluation-summary.entity';
import { UserLevelScoreSnapshot } from './entities/user-level-score-snapshot.entity';
import { EvaluationService } from './services/evaluation.service';
import { EvaluationHistoryService } from './services/evalution-history.service';
import { ProfileLevelModule } from '@modules/profile-level/profile-level.module';
import { LoggerModule } from '@modules/logger/logger.module';
import { SpeaksModule } from '@modules/speaks/speaks.module';
import { EvaluationHistory } from './entities/evalution-history.entity';
import { EvaluationHistoryFolder } from './entities/evalution-history-folder.entity';
import { ProgressController } from './controllers/progress.controller';
import { GetProgressPathHandler } from './services/progress-evaluation.service';
import { RankModule } from '@modules/rank/rank.module';
import { StreakModule } from '@modules/streak/streak.module';
import { HistoryModule } from '@modules/history/history.module';
import { DetectiveLanguageService } from '@modules/detective-language/services/detective-language.service';
import { CoinModule } from '@modules/coin/coin.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      EvaluationHistory,
      LessonEvaluationSummary,
      UserEvaluationSummary,
      UserLevelScoreSnapshot,
      EvaluationHistoryFolder,
    ]),
    AzurePronunciationModule,
    ProfileLevelModule,
    LoggerModule,
    // forwardRef: RankService giờ inject ngược EvaluationService (điểm per-level
    // cho leaderboard) → vòng module EvaluationModule ↔ RankModule (2026-06-19).
    forwardRef(() => RankModule),
    StreakModule,
    SpeaksModule,
    HistoryModule,
    CoinModule,
  ],
  controllers: [EvaluationController, ProgressController, InternalEvaluationController],
  providers: [
    EvaluationService,
    EvaluationHistoryService,
    GetProgressPathHandler,
    DetectiveLanguageService,
  ],
  exports: [EvaluationService, EvaluationHistoryService, GetProgressPathHandler],
})
export class EvaluationModule {}
