import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { DataSource } from 'typeorm';
import { HistoriesLearningPathService, UserIntent } from '../services/histories-learning.service';
import { StepType } from 'src/common/cache/cache.service';

@Controller('progress')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@ApiTags('Progress')
export class ProgressController {
  constructor(
    private historiesLearningPathService: HistoriesLearningPathService,
    private dataSource: DataSource,
  ) {}

  @Get('messages')
  async getMessagesProgress(@Query() query: { historyId: number }) {
    return await this.historiesLearningPathService.getMessageHistories(query.historyId);
  }

  @Get('progress')
  async getProgress(@Query() query: { userId: string; lessonId: number }) {
    return await this.historiesLearningPathService.createProgressHistory(
      query.userId,
      query.lessonId,
    );
  }

  @Post('/create/message')
  async createMessageProgress(
    @Body()
    data: {
      progressId: number;
      task: string;
      inputUser?: string;
      responseAI?: string;
      metadata?: {
        stepId?: number;
        stepType?: StepType;
        word?: string;
        blockType?: number;
        subTaskOrder?: number;
        progressPercentage: number;
        lessonCompleted: boolean;
        lessonId?: number;
        userId?: string;
        userAction: boolean;
        detectedLanguage?: string;
        isEvaluation?: boolean;
      };
      userIntent: UserIntent;
      voiceUrl?: string;
    },
  ) {
    return await this.historiesLearningPathService.createMessageHistories(
      this.dataSource.manager,
      data.progressId,
      data.task,
      data.inputUser,
      data.responseAI,
      data.metadata,
      data.voiceUrl,
    );
  }
}
