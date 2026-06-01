import { Controller, Delete, Get, Param, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { responseSuccess } from '@share/utils/response-schema';
import type { Request, Response } from 'express';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { LessonDetailQueryDto, LessonResultQueryDto } from '../dto/lesson-detail.dto';
import { LessonsService } from '../services/lessons.service';

@ApiTags('Lessons')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('lessons')
export class LessonsController {
  constructor(private readonly lessonsService: LessonsService) {}

  @Get('detail')
  @ApiOperation({ summary: 'Get combined lesson detail (learning + speak + roleplay)' })
  @ApiResponse({ status: 200 })
  async getLessonDetail(@Query() query: LessonDetailQueryDto) {
    const data = await this.lessonsService.getLessonDetail(query.lessonBundleId);
    return responseSuccess(data);
  }

  @Get('result/learning')
  @ApiOperation({ summary: 'Get learning tab result' })
  @ApiResponse({ status: 200 })
  async getLearningResult(
    @Query() query: LessonResultQueryDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const userId = (req as { user?: { sub?: string } }).user?.sub ?? '';
    const wantsStream = true;

    if (!wantsStream) {
      const data = await this.lessonsService.getLearningResult(query.lessonBundleId, userId);
      return responseSuccess(data);
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(`: connected\n\n`);

    let closed = false;
    const onClose = () => {
      closed = true;
    };
    req.on('close', onClose);
    req.on('end', onClose);

    const sendEvent = (event: string, data: unknown) => {
      if (closed) return;
      res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    this.lessonsService
      .getLearningResultStream(query.lessonBundleId, userId, {
        onEvaluation: (payload) => sendEvent('evaluation', payload),
        onCommentToken: (token) => sendEvent('comment', { token }),
        onCommentDone: (payload) => sendEvent('comment_done', payload),
      })
      .then(() => res.end())
      .catch((err) => {
        sendEvent('error', { message: err instanceof Error ? err.message : String(err) });
        res.end();
      });
  }

  @Get('result/speak')
  @ApiOperation({ summary: 'Get speak tab result' })
  @ApiResponse({ status: 200 })
  async getSpeakResult(@Query() query: LessonResultQueryDto, @Req() req: Request) {
    const userId = (req as { user?: { sub?: string } }).user?.sub ?? '';
    const data = await this.lessonsService.getSpeakResult(query.lessonBundleId, userId);
    return responseSuccess(data);
  }

  @Get('result/roleplay')
  @ApiOperation({ summary: 'Get roleplay tab result' })
  @ApiResponse({ status: 200 })
  async getRoleplayResult(@Query() query: LessonResultQueryDto, @Req() req: Request) {
    const userId = (req as { user?: { sub?: string } }).user?.sub ?? '';
    const data = await this.lessonsService.getRoleplayResult(query.lessonBundleId, userId);
    return responseSuccess(data);
  }

  @Get('result/overall')
  @ApiOperation({ summary: 'Get overall lesson result' })
  @ApiResponse({ status: 200 })
  async getOverallResult(
    @Query() query: LessonResultQueryDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const userId = (req as { user?: { sub?: string } }).user?.sub ?? '';
    const wantsStream = true;

    if (!wantsStream) {
      const data = await this.lessonsService.getOverallResult(query.lessonBundleId, userId);
      return responseSuccess(data);
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(`: connected\n\n`);

    let closed = false;
    const onClose = () => {
      closed = true;
    };
    req.on('close', onClose);
    req.on('end', onClose);

    const sendEvent = (event: string, data: unknown) => {
      if (closed) return;
      res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    this.lessonsService
      .getOverallResultStream(query.lessonBundleId, userId, {
        onEvaluation: (payload) => sendEvent('evaluation', payload),
        onCommentToken: (token) => sendEvent('comment', { token }),
        onCommentDone: (payload) => sendEvent('comment_done', payload),
      })
      .then(() => res.end())
      .catch((err) => {
        sendEvent('error', { message: err instanceof Error ? err.message : String(err) });
        res.end();
      });
  }

  @Get('result/demo')
  @ApiOperation({ summary: 'Get demo result' })
  @ApiResponse({ status: 200 })
  async getDemoResult(@Req() req: Request) {
    const userId = (req as { user?: { sub?: string } }).user?.sub ?? '';
    const data = await this.lessonsService.getDemoResult(userId);
    return responseSuccess(data);
  }

  @Get('continue')
  @ApiOperation({ summary: 'Get continue lesson bundle results (learning/speak/roleplay)' })
  @ApiResponse({ status: 200 })
  async getContinueLessonBundle(@Query() query: LessonResultQueryDto, @Req() req: Request) {
    const userId = (req as { user?: { sub?: string } }).user?.sub ?? '';
    const data = await this.lessonsService.getContinueLessonBundle(query.lessonBundleId, userId);
    return responseSuccess(data);
  }

  @Delete('reset/:id')
  async deleteProgresLesson(@Param('id') lessonId: number, @Query('userId') userId: string) {
    return responseSuccess(this.lessonsService.resetLesson(userId, lessonId));
  }
}
