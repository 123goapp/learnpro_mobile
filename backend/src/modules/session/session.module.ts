import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Device } from '../device/entities/device.entity';
import { User } from '../user/entities/user.entity';
import { SessionController } from './controllers/session.controller';
import { Session } from './entities/session.entity';
import { SessionService } from './services/session.service';

@Module({
  imports: [TypeOrmModule.forFeature([Session, User, Device])],
  controllers: [SessionController],
  providers: [SessionService],
  exports: [SessionService],
})
export class SessionModule {}
