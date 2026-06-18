import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { OpenAIModule } from '@modules/openai/openai.module';
import { Module } from '@nestjs/common';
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
    // 2026-06-18: GỠ `ScheduleModule.forRoot()` ở đây — nó đã đăng ký ở
    // app.module (root). Đăng ký 2 lần → 2 SchedulerOrchestrator → MỌI @Cron
    // fire 2 LẦN (rank snapshot bị nhân đôi row, freetalk cleanup chạy 2×).
    // @Cron trong module này (histories-freetalk.service) vẫn chạy bình thường
    // vì root ScheduleModule quét @Cron trên TOÀN app, không cần forRoot lại.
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
