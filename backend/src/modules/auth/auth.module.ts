import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Device } from '../device/entities/device.entity';
import { User } from '../user/entities/user.entity';
import { AuthController } from './controllers/auth.controller';
import { AuthService } from './services/auth.service';
import { Survey } from '@modules/survey/entities/survey.entity';
import { Profile } from '@modules/profile/entities/profile.entity';
import { CoinModule } from '@modules/coin/coin.module';

@Module({
  imports: [TypeOrmModule.forFeature([Device, User, Survey, Profile]), CoinModule],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
