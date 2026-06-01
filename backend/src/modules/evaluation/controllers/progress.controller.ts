import { Controller, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { GetProgressPathHandler } from '../services/progress-evaluation.service';

@Controller('progress')
@ApiTags('Progress Evalution')
export class ProgressController {
  constructor(private readonly getProgressPathHandler: GetProgressPathHandler) {}
  @Post('/week')
  @ApiOperation({
    summary: 'Get user progress evaluation by week',
    description: 'Returns the weekly progress evaluation data for a specific user.',
  })
  @ApiQuery({
    name: 'userId',
    type: String,
    required: true,
    example: 'user_123',
    description: 'User ID used to calculate weekly progress.',
  })
  @ApiOkResponse({
    description: 'Weekly progress evaluation returned successfully.',
    schema: {
      example: {
        success: true,
        data: {
          userId: 'user_123',
          type: 'week',
          progress: {
            completedLessons: 12,
            totalLessons: 20,
            completionPercentage: 60,
            learningMinutes: 145,
          },
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'Invalid or missing userId.',
    schema: {
      example: {
        statusCode: 400,
        message: 'userId is required',
        error: 'Bad Request',
      },
    },
  })
  async progressWeek(@Query('userId') userId: string) {
    return await this.getProgressPathHandler.execute({
      userId,
    });
  }
}
