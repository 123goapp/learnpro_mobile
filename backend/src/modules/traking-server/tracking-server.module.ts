import { User } from '@modules/user/entities/user.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TrackingServerController } from './controllers/tracking-server.controller';
import { TimeConnectLivekit } from './entities/time-connect-livekit.entity';
import { TimeResponseLivekit } from './entities/time-response-livekit.entity';
import { TrackingServerService } from './services/tracking-server.service';

@Module({
  imports: [TypeOrmModule.forFeature([TimeConnectLivekit, TimeResponseLivekit, User])],
  controllers: [TrackingServerController],
  providers: [TrackingServerService],
  exports: [TrackingServerService],
})
export class TrackingServerModule {}
