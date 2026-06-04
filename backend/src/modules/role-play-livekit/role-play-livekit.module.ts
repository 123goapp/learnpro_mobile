import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { UserModule } from '@modules/user/user.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CacheLivekitRoleplayService } from 'src/common/cache/cache-livekit-roleplay.service';
import { ReportRoleplayLivekitController } from './controllers/report-roleplay-livekit.controller';
import { RoleplayLivekitController } from './controllers/role-play-livekit.controller';
import { SeedRoleplayLivekitController } from './controllers/seed-roleplay-livekit.controller';
import { CustomRoleplayController } from './controllers/custom-roleplay.controller';
import { CategoryRoleplay } from './entities/category-roleplay.entity';
import { HistoryRoleplayLivekit } from './entities/history-roleplay-livekit.entity';
import { ProgressRoleplayLivekit } from './entities/progress-roleplay-livekit.entity';
import { Roleplay } from './entities/roleplay.entity';
import { RoleplayTask } from './entities/task-roleplay.entity';
import { HistoryService } from './services/history-roleplay-livekit.service';
import { ReportRoleplayLivekitService } from './services/report-roleplay.service';
import { RoleplayLivekitService } from './services/role-play-livekit.service';
import { RoleplaySeederService } from './services/seeding-roleplay.service';
import { HistoryModule } from '@modules/history/history.module';
import { OpenAIModule } from '@modules/openai/openai.module';
import { CustomRoleplayService } from './services/custom-roleplay.service';
import { Character } from '@modules/character/entities/character.entity';
import { User } from '@modules/user/entities/user.entity';
import { CharacterModule } from '@modules/character/character.module';
import { CoinModule } from '@modules/coin/coin.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      CategoryRoleplay,
      Roleplay,
      RoleplayTask,
      ProgressRoleplayLivekit,
      HistoryRoleplayLivekit,
      Character,
      User,
    ]),
    UserModule,
    HistoryModule,
    OpenAIModule,
    CharacterModule,
    CoinModule,
  ],
  exports: [RoleplayLivekitService, HistoryService],
  controllers: [
    RoleplayLivekitController,
    SeedRoleplayLivekitController,
    ReportRoleplayLivekitController,
    CustomRoleplayController,
  ],
  providers: [
    RoleplayLivekitService,
    RoleplaySeederService,
    ReportRoleplayLivekitService,
    CustomRoleplayService,
    WinstonLoggerService,
    CacheLivekitRoleplayService,
    HistoryService,
  ],
})
export class RoleplayLivekitModule {}
