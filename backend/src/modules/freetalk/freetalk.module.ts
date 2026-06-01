import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { OpenAIModule } from '@modules/openai/openai.module';
import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RedisCronModule } from 'src/redis-cron/redis-cron.module';
import { CoinModule } from '../coin/coin.module';
import { Profile } from '../profile/entities/profile.entity';
import { User } from '../user/entities/user.entity';
import { FreetalkController } from './controllers/freetalk.controller';
import { InternalFreetalkController } from './controllers/internal-freetalk.controller';
import { FreetalkHistory } from './entities/freetalk-history.entity';
import { ProgressFreetalk } from './entities/progress-freetalk.entity';
import { FreetalkService } from './services/freetalk.service';
import { ConversationService } from './services/histories-freetalk.service';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    TypeOrmModule.forFeature([FreetalkHistory, ProgressFreetalk, User, Profile]),
    OpenAIModule,
    RedisCronModule,
    CoinModule,
  ],
  // Two controllers, two auth surfaces:
  //   - FreetalkController        — user-facing (AuthGuard Bearer JWT)
  //   - InternalFreetalkController — agent-only (InternalAgentGuard
  //     via X-Internal-Key). Lets the Python worker persist turns +
  //     trigger summary + stamp exit_time without holding a user JWT.
  controllers: [FreetalkController, InternalFreetalkController],
  providers: [FreetalkService, WinstonLoggerService, ConversationService],
  exports: [FreetalkService, ConversationService],
})
export class FreetalkModule {}
