import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RankHistory } from './entities/rank-history.entity';
import { RankService } from './services/rank.service';
import { RankController } from './controllers/rank.controller';
import { UserEvaluationSummary } from '@modules/evaluation/entities/user-evaluation-summary.entity';
import { Profile } from '@modules/profile/entities/profile.entity';
import { User } from '@modules/user/entities/user.entity';

@Module({
  imports: [TypeOrmModule.forFeature([RankHistory, UserEvaluationSummary, Profile, User])],
  providers: [RankService],
  controllers: [RankController],
  exports: [RankService],
})
export class RankModule {}
