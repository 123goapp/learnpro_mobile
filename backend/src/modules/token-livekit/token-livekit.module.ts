import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { UserModule } from '@modules/user/user.module';
import { FreetalkModule } from '@modules/freetalk/freetalk.module';
import { Module } from '@nestjs/common';
import { TokenLiveKitController } from './token-livekit.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '@modules/user/entities/user.entity';
import { Profile } from '@modules/profile/entities/profile.entity';

@Module({
  // FreetalkModule exports FreetalkService. The Freetalk token endpoint
  // calls `createConversation` on first entry when iOS doesn't pass a
  // `lessonId` (fresh conversation). See `generateTokenLiveKit` in the
  // controller for rationale.
  imports: [UserModule, FreetalkModule, TypeOrmModule.forFeature([User, Profile])],
  exports: [],
  controllers: [TokenLiveKitController],
  providers: [WinstonLoggerService],
})
export class TokenLiveKitModule {}
