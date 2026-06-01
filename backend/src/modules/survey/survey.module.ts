import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../user/entities/user.entity';
import { UserModule } from '../user/user.module';
import { Profile } from '../profile/entities/profile.entity';
import { SurveyController } from './controllers/survey.controller';
import { Survey } from './entities/survey.entity';
import { SurveyService } from './services/survey.service';
import { SettingsPlanService } from './services/setting-plan.service';
import { LearningModule } from '@modules/learning/learning.module';
import { FolderModule } from '@modules/folder/folder.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Survey, User, Profile]),
    UserModule,
    LearningModule,
    FolderModule,
  ],
  controllers: [SurveyController],
  providers: [SurveyService, SettingsPlanService],
  exports: [SurveyService, SettingsPlanService],
})
export class SurveyModule {}
