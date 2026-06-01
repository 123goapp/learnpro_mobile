import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AnalysisController } from './controllers/analysis.controller';
import { AnalysisService } from './services/analysis.service';
import { AnalysisHistory } from './entities/analysis-history.entity';
import { Folder } from '../folder/entities/folder.entity';
import { FolderItem } from '../folder/entities/folder-item.entity';
import { User } from '../user/entities/user.entity';
import { Profile } from '../profile/entities/profile.entity';
import { OpenAIModule } from '@modules/openai/openai.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([AnalysisHistory, Folder, FolderItem, User, Profile]),
    OpenAIModule,
  ],
  controllers: [AnalysisController],
  providers: [AnalysisService],
  exports: [AnalysisService],
})
export class AnalysisModule {}
