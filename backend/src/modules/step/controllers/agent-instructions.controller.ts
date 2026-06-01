import { ProfileService } from '@modules/profile/services/profile.service';
import { UserService } from '@modules/user/services/user.service';
import { Body, Controller, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { mappingLevelName } from '@share/utils/aes-function';
import { Level } from 'src/common/enums/level.enum';
import { AgentInstructionService } from '../services/agent-instruction.service';
import { DemoInstructionService } from '../services/demo-instruction.service';

@ApiTags('Agent Instructions')
@Controller('agent')
export class AgentInstructionController {
  constructor(
    private readonly agentInstructionService: AgentInstructionService,
    private readonly profileService: ProfileService,
    private readonly demoService: DemoInstructionService,
    private readonly userService: UserService,
  ) {}

  @Post('/next-instruction')
  async getNextInstruction(
    @Body() body: { userId: string; lessonId: number; progressId: number; userResponse: string },
  ) {
    const user = await this.profileService.findByUserId(body.userId);
    if (!user) {
      throw new Error('User not found in cache');
    }
    return this.agentInstructionService.getNextInstruction(
      body.userId,
      body.lessonId,
      body.progressId,
      body.userResponse,
      user.data.profile.nativeLanguage ?? 'English',
      (user.data.profile.level as Level) || 1,
      user.data.profile,
    );
  }

  @Post('/prompt-demo')
  async getInstructionDemo(@Body() body: { userId: string }) {
    const user = await this.userService.findSurvey(body.userId);
    const characterSelected = await this.userService.findSelectedCharacter(body.userId);
    if (!user || !characterSelected) {
      throw new Error('User not found in cache');
    }

    const level = mappingLevelName(user.data.profile.level);
    const nativeLanguage = characterSelected.data.nativeLanguage ?? 'English';

    return this.demoService.buildInstructionDemo({
      cefr: level,
      goals: user.data.survey.achievement,
      tutor: characterSelected.data.selectedCharacter.name,
      name: user.data.profile.name,
      nativeLanguage,
      feedbackStyle: characterSelected.data.selectedCharacter.feedbackStyle,
      responseLength: characterSelected.data.selectedCharacter.responseLength,
    });
  }

  @Post('/prompt-demo-greeting')
  async getInstructionDemoGreeting(@Body() body: { userId: string }) {
    const user = await this.userService.findSurvey(body.userId);
    const characterSelected = await this.userService.findSelectedCharacter(body.userId);
    if (!user || !characterSelected) {
      throw new Error('User not found in cache');
    }

    const nativeLanguage = characterSelected.data.nativeLanguage ?? 'English';

    return this.demoService.buildGreetingInstruction({
      tutor: characterSelected.data.selectedCharacter.name,
      name: user.data.profile.name,
      nativeLanguage,
    });
  }

  @Post('/prompt-demo-closing')
  async getInstructionDemoClosing(@Body() body: { userId: string }) {
    const user = await this.userService.findSurvey(body.userId);
    const characterSelected = await this.userService.findSelectedCharacter(body.userId);
    if (!user || !characterSelected) {
      throw new Error('User not found in cache');
    }

    const nativeLanguage = characterSelected.data.nativeLanguage ?? 'English';

    return this.demoService.buildClosingInstruction({
      tutor: characterSelected.data.selectedCharacter.name,
      name: user.data.profile.name,
      nativeLanguage,
    });
  }
}
