import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserStreak } from './entities/user-streak.entity';
import { StreakService } from './services/streak.service';
import { StreakController } from './controllers/streak.controller';
import { User } from '@modules/user/entities/user.entity';
import { CoinModule } from '@modules/coin/coin.module';
import { CoinTransaction } from '@modules/coin/entities/coin-transaction.entity';

@Module({
  imports: [TypeOrmModule.forFeature([UserStreak, User, CoinTransaction]), CoinModule],
  providers: [StreakService],
  controllers: [StreakController],
  exports: [StreakService],
})
export class StreakModule {}
