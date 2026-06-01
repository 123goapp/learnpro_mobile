import { HistoryModule } from '@modules/history/history.module';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { CategoryRoleplay } from '@modules/role-play-livekit/entities/category-roleplay.entity';
import { HistoryRoleplayLivekit } from '@modules/role-play-livekit/entities/history-roleplay-livekit.entity';
import { ProgressRoleplayLivekit } from '@modules/role-play-livekit/entities/progress-roleplay-livekit.entity';
import { Roleplay } from '@modules/role-play-livekit/entities/roleplay.entity';
import { RoleplayTask } from '@modules/role-play-livekit/entities/task-roleplay.entity';
import { RoleplayLivekitModule } from '@modules/role-play-livekit/role-play-livekit.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CacheLivekitRoleplayService } from 'src/common/cache/cache-livekit-roleplay.service';
import { ChatRoleplayLivekitController } from './controllers/chat-roleplay-livekit.controller';
import { ChatRoleplayLivekitService } from './services/chat-roleplay-livekit.service';
import { PromptRoleplayLivekitService } from './services/prompt-roleplay-livekit.service';
import { CoinModule } from '@modules/coin/coin.module';

@Module({
  imports: [
    RoleplayLivekitModule,
    HistoryModule,
    TypeOrmModule.forFeature([
      CategoryRoleplay,
      Roleplay,
      RoleplayTask,
      ProgressRoleplayLivekit,
      HistoryRoleplayLivekit,
    ]),
    CoinModule,
  ],
  exports: [ChatRoleplayLivekitService, PromptRoleplayLivekitService, WinstonLoggerService],
  controllers: [ChatRoleplayLivekitController],
  providers: [
    ChatRoleplayLivekitService,
    PromptRoleplayLivekitService,
    WinstonLoggerService,
    CacheLivekitRoleplayService,
  ],
})
export class ChatRoleplayLivekitModule {}
