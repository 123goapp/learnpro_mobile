import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { SelfUserGuard } from 'src/common/guards/self-user.guard';
import { responseSuccess } from '@share/utils/response-schema';
import { LessonHistoryService } from '../services/lesson-history.service';
import { QueryLessonHistoryDto } from '../dtos/query-history.dto';

@ApiTags('Lesson-History')
@ApiBearerAuth()
// P2 2026-06-21: + SelfUserGuard — `:userId` (ưu tiên hơn `:lessonId`) PHẢI = token sub.
@UseGuards(AuthGuard, SelfUserGuard)
@Controller('history')
export class LessonHistoryController {
  constructor(private readonly lessonHistoryService: LessonHistoryService) {}

  @Get('user/:userId/lesson/:lessonId')
  @ApiOperation({ summary: 'Get lesson summary history by user and lesson' })
  @ApiOkResponse({ description: 'Lesson summary history' })
  async getLessonHistory(@Param('userId') userId: string, @Param('lessonId') lessonId: number) {
    const summary = await this.lessonHistoryService.getSummary(userId, Number(lessonId));
    return responseSuccess(summary);
  }

  @Get('user/:userId')
  @ApiOperation({ summary: 'Get lesson summary history list by user' })
  @ApiOkResponse({ description: 'Lesson summary history list' })
  async getLessonHistoryList(
    @Param('userId') userId: string,
    @Query() query: QueryLessonHistoryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const order = query.order ?? 'DESC';
    const result = await this.lessonHistoryService.getList(userId, page, limit, order);
    return responseSuccess(result);
  }
}
