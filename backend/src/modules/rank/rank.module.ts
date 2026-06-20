import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RankHistory } from './entities/rank-history.entity';
import { RankService } from './services/rank.service';
import { RankController } from './controllers/rank.controller';
import { UserEvaluationSummary } from '@modules/evaluation/entities/user-evaluation-summary.entity';
import { Profile } from '@modules/profile/entities/profile.entity';
import { User } from '@modules/user/entities/user.entity';
import { EvaluationModule } from '@modules/evaluation/evaluation.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([RankHistory, UserEvaluationSummary, Profile, User]),
    // forwardRef: rank dùng điểm per-level (getEvaluationSnapshot) cho leaderboard
    // = ĐÚNG điểm Home → vòng module với EvaluationModule (2026-06-19).
    forwardRef(() => EvaluationModule),
  ],
  providers: [RankService],
  controllers: [RankController],
  exports: [RankService],
})
export class RankModule {}
