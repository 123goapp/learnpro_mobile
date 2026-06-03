import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { LearningLesson } from '@modules/learning/entities/lesson.entity';
import { LessonBundle } from '@modules/lessons/entities/lesson-bundle.entity';
import { Roleplay } from '@modules/role-play-livekit/entities/roleplay.entity';
import { Profile } from '@modules/profile/entities/profile.entity';
import { User } from '@modules/user/entities/user.entity';
import { Character } from '@modules/character/entities/character.entity';
import { FreetalkHistory } from '@modules/freetalk/entities/freetalk-history.entity';
import { ProgressFreetalk } from '@modules/freetalk/entities/progress-freetalk.entity';
import { FreetalkModule } from '@modules/freetalk/freetalk.module';
import { Survey } from '@modules/survey/entities/survey.entity';

import { AgentContextController } from './controllers/agent-context.controller';
import { AgentContextService } from './services/agent-context.service';
import { LearningContentCurated } from './entities/learning-content-curated.entity';
import { RoleplayCurated } from './entities/roleplay-curated.entity';
import { DemoLesson } from './entities/demo-lesson.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      LearningLesson,
      LessonBundle,
      Roleplay,
      Profile,
      User,
      Character,
      FreetalkHistory,
      ProgressFreetalk,
      LearningContentCurated,
      RoleplayCurated,
      Survey,
      DemoLesson,
    ]),
    // FreetalkService cung cấp summarizeLatest (cached) cho agent context.
    // forwardRef vì FreetalkModule cũng có thể tham chiếu lại agent-context
    // qua các cross-module helper trong tương lai.
    forwardRef(() => FreetalkModule),
  ],
  controllers: [AgentContextController],
  providers: [AgentContextService],
  exports: [AgentContextService],
})
export class AgentContextModule {}
