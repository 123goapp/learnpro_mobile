import {
  Body,
  Controller,
  Get,
  InternalServerErrorException,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { responseSuccess } from '@share/utils/response-schema';
import {
  CharacterReplyDto,
  CheckAndImproveDto,
  CheckTaskDto,
  GetHistoryDto,
  GetProgressDto,
  HintDto,
  ImproveDto,
  ResetProgressDTO,
  SaveProgressLessonDto,
  SaveTaskDoneDto,
  VoiceDto,
} from '../dto/chat-roleplay-livekit.dto';
import { ChatRoleplayLivekitService } from '../services/chat-roleplay-livekit.service';
import { PromptRoleplayLivekitService } from '../services/prompt-roleplay-livekit.service';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { SelfUserBodyGuard } from 'src/common/guards/self-user-body.guard';
import { CoinService } from '@modules/coin/services/coin.service';
import { CoinTransactionSource } from '@modules/coin/entities/coin-transaction.entity';

@Controller('chat-roleplay-livekit')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@ApiTags('Chat Roleplay Livekit')
export class ChatRoleplayLivekitController {
  constructor(
    private readonly promptService: PromptRoleplayLivekitService,
    private readonly chatRoleplayLivekitService: ChatRoleplayLivekitService,
    private readonly coinService: CoinService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  @Post('check-improve')
  @ApiOperation({
    summary: 'Check if learner sentence needs improvement',
    description:
      'Returns true if the sentence should be improved, false if it is already correct and natural.',
  })
  @ApiBody({ type: CheckAndImproveDto })
  @ApiResponse({
    status: 201,
    description: 'Returns true or false',
    schema: { example: { result: true } },
  })
  @UseGuards(SelfUserBodyGuard) // P2b: body.userId === sub
  async checkImprove(@Body() body: CheckAndImproveDto) {
    return await this.promptService.buildPromptCheckImprove(
      body.userId,
      body.lessonId,
      body.aiResponse,
      body.userResponse,
    );
  }

  @Post('improve')
  @ApiOperation({
    summary: 'Improve learner sentence',
    description: 'Returns an improved version of the learner sentence with a short explanation.',
  })
  @ApiBody({ type: ImproveDto })
  @ApiResponse({
    status: 201,
    description: 'Improved sentence and explanation',
    schema: {
      example: {
        improved_sentence: 'My name is Linh.',
        explanation: 'Use "is" instead of "are" because "name" is singular.',
      },
    },
  })
  @UseGuards(SelfUserBodyGuard) // P2b: body.userId === sub
  async improve(@Body() body: ImproveDto) {
    return await this.promptService.buildPromptImprove(
      body.userId,
      body.lessonId,
      body.aiResponse,
      body.userResponse,
      body.progressId,
    );
  }

  @Post('hint')
  @ApiOperation({
    summary: 'Get a hint for the learner',
    description:
      'Returns a short sentence pattern and example to help the learner continue the conversation.',
  })
  @ApiBody({ type: HintDto })
  @ApiResponse({
    status: 201,
    description: 'Plain text hint',
    schema: {
      example: 'You can say: "My name is ___." Example: My name is Linh.',
    },
  })
  async hint(@Body() body: HintDto) {
    const prompt = await this.promptService.buildPromptHint(body.lessonId, body.aiResponse);

    const hint = await this.promptService.callOpenAIWithPrompt<string>(prompt);

    if (!hint || typeof hint !== 'string') {
      throw new InternalServerErrorException('Failed to generate hint');
    }
    // Bug 2026-06-05 (hint trừ 20): the iOS client ALSO deducts the hint cost
    // via POST /coins/spend (source spend_hint, -10) right after receiving the
    // hint. Auto-deducting here too charged the learner TWICE (-20). The FE
    // /coins/spend call is the single source of truth, so do NOT deduct here.
    return responseSuccess(hint.trim());
  }

  @Post('check-task')
  @ApiOperation({
    summary: 'Check which tasks the learner completed',
    description: 'Returns a JSON array of task numbers that the learner message fulfills.',
  })
  @ApiBody({ type: CheckTaskDto })
  @ApiResponse({
    status: 201,
    description: 'Array of completed task numbers',
    schema: { example: [1, 2] },
  })
  async checkTask(@Body() body: CheckTaskDto) {
    const prompt = await this.promptService.buildPromptCheckTask(body.lessonId, body.userResponse);

    const resultTask = JSON.parse(await this.promptService.callOpenAIWithPrompt(prompt));
    return resultTask;
  }

  @Post('prompt-check-task')
  @ApiOperation({
    summary: 'Check which tasks the learner completed',
    description: 'Returns a JSON array of task numbers that the learner message fulfills.',
  })
  @ApiBody({ type: CheckTaskDto })
  @ApiResponse({
    status: 201,
    description: 'Array of completed task numbers',
    schema: { example: 'Prompting...' },
  })
  async promptCheckTask(@Body() body: CheckTaskDto) {
    const prompt = await this.promptService.buildPromptCheckTask(body.lessonId, body.userResponse);

    return responseSuccess(prompt);
  }

  @Post('character-reply')
  @ApiOperation({
    summary: 'Get character reply to learner message',
    description: 'Returns a natural reply from the character to continue the conversation.',
  })
  @ApiBody({ type: CharacterReplyDto })
  @ApiResponse({
    status: 201,
    description: 'Plain text character reply',
    schema: {
      example: 'Xin chao em',
    },
  })
  async characterReply(@Body() body: CharacterReplyDto) {
    const prompt = await this.promptService.buildPromptCharacterReply(body.lessonId);

    return responseSuccess(prompt);
  }

  @Post('prompt-greeting')
  @ApiOperation({
    summary: 'Get prompt greeting',
    description: 'Returns prompt a greeting',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        lessonId: { type: 'number', example: 1 },
      },
      required: ['lessonId'],
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Plain text greeting prompt',
    schema: {
      type: 'string',
      example: 'Prompting...',
    },
  })
  async promptGreeting(@Body() body: { lessonId: number }) {
    const { lessonId } = body;
    return responseSuccess(await this.promptService.buildPromptHello(lessonId));
  }

  @Post('prompt-done')
  @ApiOperation({
    summary: 'Get prompt done',
    description: 'Returns prompt a done',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        lessonId: { type: 'number', example: 1 },
      },
      required: ['lessonId'],
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Plain text done prompt',
    schema: {
      type: 'string',
      example: 'Prompting...',
    },
  })
  async promptDoneWholeTasks(@Body() body: { lessonId: number }) {
    const { lessonId } = body;
    return responseSuccess(await this.promptService.buildPromptDone(lessonId));
  }

  @Post('prompt-character-reply')
  @ApiOperation({
    summary: 'Get prompt character reply to learner message',
    description: 'Returns prompt a natural reply from the character to continue the conversation.',
  })
  @ApiBody({ type: CharacterReplyDto })
  @ApiResponse({
    status: 201,
    description: 'Plain text character reply',
    example: 'Prompting...',
  })
  async promptCharacterReply(@Body() body: CharacterReplyDto) {
    const prompt = await this.promptService.buildPromptCharacterReply(body.lessonId);
    return responseSuccess(prompt);
  }

  @Post('voice')
  @ApiOperation({
    summary: 'Get voice config for character',
    description:
      'Returns voice, instructions, and model type for TTS based on the character of the lesson.',
  })
  @ApiBody({ type: VoiceDto })
  @ApiResponse({
    status: 201,
    description: 'Voice configuration',
    schema: {
      example: {
        voice: 'nova',
        instructions:
          'Speak as Ms. Anna, a 18-30 character. Personality: Friendly: 90%, Polite: 85%, Patient: 52%',
        type: 'tts-1',
      },
    },
  })
  async voice(@Body() body: VoiceDto) {
    const config = await this.promptService.buildPromptVoice(body.lessonId);
    return config;
  }

  @Post('save-task-done')
  @ApiOperation({ summary: 'Mark tasks as done in a lesson' })
  @ApiBody({ type: SaveTaskDoneDto })
  @ApiOkResponse({ description: 'Tasks saved successfully' })
  @UseGuards(SelfUserBodyGuard) // P2b: data.userId === sub
  async saveTaskDoneInLesson(@Body() data: SaveTaskDoneDto) {
    return await this.chatRoleplayLivekitService.saveTaskDoneInLesson(
      data.lessonId,
      data.userId,
      data.taskIds,
    );
  }

  @Post('save-progress')
  @ApiOperation({ summary: 'Save lesson progress messages' })
  @ApiBody({ type: SaveProgressLessonDto })
  @ApiOkResponse({ description: 'Progress saved successfully' })
  @UseGuards(SelfUserBodyGuard) // P2b: data.userId === sub
  async saveProgressLesson(@Body() data: SaveProgressLessonDto) {
    return await this.chatRoleplayLivekitService.saveProgressLesson(
      data.lessonId,
      data.userId,
      data.taskId,
      data.aiResponse,
      data.userResponse,
    );
  }

  @Get('history')
  @ApiOperation({ summary: 'Get roleplay history by userId' })
  @ApiOkResponse({ description: 'History list with pagination' })
  @UseGuards(SelfUserBodyGuard) // P2b: query.userId === sub
  async getHistory(@Query() query: GetHistoryDto) {
    return await this.chatRoleplayLivekitService.getHistory(
      query.userId,
      query.page,
      query.limit,
      query.lessonId,
    );
  }

  @Get('progress')
  @ApiOperation({ summary: 'Get progress by userId and lessonId' })
  @ApiOkResponse({ description: 'Progress list with pagination' })
  @UseGuards(SelfUserBodyGuard) // P2b: query.userId === sub
  async getProgress(@Query() query: GetProgressDto) {
    return await this.chatRoleplayLivekitService.getProgress(
      query.userId,
      query.lessonId,
      query.page,
      query.limit,
    );
  }

  @Post('/reset')
  @ApiOperation({ summary: 'Reset progress Learning Roleplay with UserId and LessonId' })
  @ApiOkResponse({ description: 'Reset progress success' })
  @UseGuards(SelfUserBodyGuard) // P2b: query.userId === sub (chặn reset roleplay người khác)
  async resetProgress(@Query() query: ResetProgressDTO) {
    const result = await this.chatRoleplayLivekitService.resetProgress(
      query.userId,
      query.lessonId,
    );
    // Reset RolePlay xoá raw evaluation_histories ROLEPLAY nhưng KHÔNG đụng
    // user_evaluation_summaries → Home stale. Phát event recompute điểm Home.
    if (query.userId) this.eventEmitter.emit('user.summary.recompute', { userId: query.userId });
    return result;
  }
}
