import { CoinModule } from '@modules/coin/coin.module';
import { CoinTransaction } from '@modules/coin/entities/coin-transaction.entity';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { UserStreak } from '@modules/streak/entities/user-streak.entity';
import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { TypeOrmModule } from '@nestjs/typeorm';
import multer from 'multer';
import { Character } from '../character/entities/character.entity';
import { UserCharacterOwnership } from '../character/entities/user-character-ownership.entity';
import { Feedback } from '../feedback/entities/feedback.entity';
import { Profile } from '../profile/entities/profile.entity';
import { Report } from '../report/entities/report.entity';
import { Session } from '../session/entities/session.entity';
import { Survey } from '../survey/entities/survey.entity';
import { UserController } from './controllers/user.controller';
import { User } from './entities/user.entity';
import { UserService } from './services/user.service';

@Module({
  imports: [
    MulterModule.register({
      storage: multer.memoryStorage(),
      limits: { fieldSize: 5 * 1024 * 1024 },
    }),
    TypeOrmModule.forFeature([
      User,
      Profile,
      Survey,
      Character,
      UserCharacterOwnership,
      Feedback,
      Report,
      Session,
      UserStreak,
      CoinTransaction,
    ]),
    CoinModule,
  ],
  controllers: [UserController],
  providers: [UserService, WinstonLoggerService],
  exports: [UserService],
})
export class UserModule {}
