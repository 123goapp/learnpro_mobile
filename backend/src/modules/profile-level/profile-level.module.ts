import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Profile } from '@modules/profile/entities/profile.entity';
import { ProfileLevelService } from './services/profile-level.service';

@Module({
  imports: [TypeOrmModule.forFeature([Profile])],
  providers: [ProfileLevelService],
  exports: [ProfileLevelService],
})
export class ProfileLevelModule {}
