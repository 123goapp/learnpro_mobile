import { UserProgressLearningLessonHistory } from '@modules/history/entities/history-progress-learning-lesson.entity';
import { UserProgressHistory } from '@modules/history/entities/history-progress-learning.entity';
import { LearningLesson } from '@modules/learning/entities/lesson.entity';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { Profile } from '@modules/profile/entities/profile.entity';
import { ProfileModule } from '@modules/profile/profile.module';
import { User } from '@modules/user/entities/user.entity';
import { UserModule } from '@modules/user/user.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CachePromptLearnPathService } from 'src/common/cache/cache-prompt_LearnPath_Livekit.service';
import { CacheServiceLearning } from 'src/common/cache/cache.service_learning.service';
import { AgentInstructionController } from './controllers/agent-instructions.controller';
import { Step, StepContent } from './entities/step.entity';
import { AgentInstructionService } from './services/agent-instruction.service';
import { BuildPromptEvalutionsService } from './services/build-prompt-evalutions.service';
import { DemoInstructionService } from './services/demo-instruction.service';
import { CoinModule } from '@modules/coin/coin.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      UserProgressLearningLessonHistory,
      Profile,
      Step,
      StepContent,
      UserProgressHistory,
      LearningLesson,
      User,
    ]),
    ProfileModule,
    UserModule,
    CoinModule,
  ],
  controllers: [AgentInstructionController],
  providers: [
    AgentInstructionService,
    BuildPromptEvalutionsService,
    WinstonLoggerService,
    CacheServiceLearning,
    CachePromptLearnPathService,
    DemoInstructionService,
  ],
  exports: [AgentInstructionService, BuildPromptEvalutionsService],
})
export class StepModule {}
