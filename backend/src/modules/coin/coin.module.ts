import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CoinTransaction } from './entities/coin-transaction.entity';
import { CoinService } from './services/coin.service';
import { CoinController } from './controllers/coin.controller';
import { User } from '@modules/user/entities/user.entity';
import { UserStreak } from '@modules/streak/entities/user-streak.entity';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';

@Module({
  imports: [TypeOrmModule.forFeature([CoinTransaction, User, UserStreak])],
  providers: [CoinService, WinstonLoggerService],
  controllers: [CoinController],
  exports: [CoinService],
})
export class CoinModule {}
