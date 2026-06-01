import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { IResponse, responseSuccess } from '../../../share/utils/response-schema';
import { LearningLesson } from '../../learning/entities/lesson.entity';
import {
  CreateUserProgressLessonHistoryDto,
  UpdateUserProgressHistoryDto,
  UpdateUserProgressLessonHistoryDto,
  UserProgressLessonHistoryQueryDto,
} from '../dtos/progress-lesson.dto';
import { UserProgressLearningLessonHistory } from '../entities/history-progress-learning-lesson.entity';
import { UserProgressHistory } from '../entities/history-progress-learning.entity';
import { ILessonInfo } from '../interfaces/history.interface';
import { UserProgressLessonHistoryService } from '../services/progress-lesson.service';

@ApiTags('Learning-ProgressLearningStatus')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('progress-learning-history')
export class ProgressLearningStatusController {
  constructor(private readonly progressLearningHistoryService: UserProgressLessonHistoryService) {}

  @Post('question')
  @ApiOperation({
    summary: 'Create a new progress learning question history entry',
  })
  @ApiResponse({
    status: 201,
    description: 'The progress learning question history entry has been successfully created.',
  })
  async create(
    @Body() createHistoryDto: CreateUserProgressLessonHistoryDto,
  ): Promise<IResponse<ILessonInfo>> {
    const newProgressLearningStatus =
      await this.progressLearningHistoryService.create(createHistoryDto);
    return responseSuccess(newProgressLearningStatus);
  }

  @Post('unlock')
  @ApiOperation({
    summary: 'Unlock a progress learning status',
  })
  @ApiResponse({
    status: 200,
    description: 'Successfully unlocked the progress learning status.',
  })
  async unlock(
    @Body() updateHistoryDto: UpdateUserProgressLessonHistoryDto,
  ): Promise<IResponse<UserProgressHistory>> {
    try {
      const updatedProgressLearningStatus =
        await this.progressLearningHistoryService.unLockLearningLessonHistory(updateHistoryDto);
      return responseSuccess(updatedProgressLearningStatus);
    } catch (error) {
      throw new BadRequestException('Failed to unlock progress learning status.');
    }
  }

  @Put()
  @ApiOperation({
    summary: 'Update a progress learning history entry',
  })
  @ApiResponse({
    status: 200,
    description: 'Successfully updated the progress learning history entry.',
  })
  async update(
    @Body() updateHistoryDto: UpdateUserProgressHistoryDto,
  ): Promise<IResponse<unknown>> {
    const updatedProgressLearningStatus =
      await this.progressLearningHistoryService.updateUserProgressHistoryDto(updateHistoryDto);
    return responseSuccess(updatedProgressLearningStatus);
  }

  @Get()
  @ApiOperation({
    summary: 'Get a specific progress learning history entry by ID',
  })
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved the progress learning history entry.',
  })
  async findAll(
    @Query() query: UserProgressLessonHistoryQueryDto,
  ): Promise<IResponse<UserProgressLearningLessonHistory[]>> {
    const progressLearningStatus =
      await this.progressLearningHistoryService.getLearningLessonHistoryByUserLessonBlock(query);
    return responseSuccess(progressLearningStatus);
  }

  @Get('lessons/latest/:userId')
  @ApiOperation({
    summary: 'Get the latest lesson info for a specific user',
  })
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved the latest lesson info for the user.',
  })
  async getLatestLessonInfo(@Query('userId') userId: string): Promise<IResponse<LearningLesson>> {
    const latestLessonInfo = await this.progressLearningHistoryService.getLatestLessonInfo(userId);
    return responseSuccess(latestLessonInfo);
  }

  @Delete()
  @ApiOperation({
    summary: 'Delete a specific user subtopic history entry by ID',
  })
  @ApiResponse({
    status: 200,
    description: 'Successfully deleted the user subtopic history entry.',
  })
  async remove(
    @Query() query: UpdateUserProgressLessonHistoryDto,
  ): Promise<IResponse<{ deleted: boolean }>> {
    await this.progressLearningHistoryService.deleteUserProgress(query);
    return responseSuccess({ deleted: true });
  }
}
