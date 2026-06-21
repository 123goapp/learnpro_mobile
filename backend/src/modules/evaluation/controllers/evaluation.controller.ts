import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import * as fs from 'fs';
import { diskStorage } from 'multer';
import * as path from 'path';
import { ApiResponseDto } from 'src/common/dto/api-response.dto';
import { PaginatedResponseDto } from 'src/common/dto/paginated-response.dto';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { SelfUserBodyGuard } from 'src/common/guards/self-user-body.guard';
import { assertSelfOrThrow } from 'src/common/guards/self-user.util';
import { DemoEvaluationDto } from '../dtos/demo-evaluation.dto';
import { LearningEvaluationDto } from '../dtos/learning-evaluation.dto';
import { QueryEvaluationHistoryDto } from '../dtos/query-evaluation-history.dto';
import { RoleplayEvaluationDto } from '../dtos/roleplay-evaluation.dto';
import { SpeakEvaluationDto } from '../dtos/speak-evaluation.dto';
import { EvaluationService } from '../services/evaluation.service';
import { EvaluationHistoryService } from '../services/evalution-history.service';

const TEMP_AUDIO_DIR = './temp_audio';
const tempAudioStorage = diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(TEMP_AUDIO_DIR, { recursive: true });
    cb(null, TEMP_AUDIO_DIR);
  },
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${unique}${path.extname(file.originalname)}`);
  },
});

@ApiTags('evaluation')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('evaluation')
export class EvaluationController {
  constructor(
    private readonly evaluationService: EvaluationService,
    private readonly evaluationHistoryService: EvaluationHistoryService,
  ) {}

  @Post('learning')
  @ApiOperation({ summary: 'Evaluate learning step (vocabulary/grammar/blank)' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        userId: { type: 'string' },
        lessonId: { type: 'number' },
        stepType: { type: 'string', enum: ['vocabulary', 'grammar', 'blank', 'completed'] },
        progressId: { type: 'number' },
      },
      required: ['userId', 'lessonId', 'progressId'],
    },
  })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  @UseGuards(SelfUserBodyGuard) // P2b: body.userId === sub (JSON body — multer-routes speak/roleplay/demo để P2c)
  assessLearning(@Body() body: LearningEvaluationDto) {
    return this.evaluationService.assessLearning(body);
  }

  @Post('speak')
  @ApiOperation({ summary: 'Evaluate scripted speak' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        userId: { type: 'string' },
        lessonId: { type: 'number' },
        wordId: { type: 'number' },
        referenceText: { type: 'string' },
      },
      required: ['file', 'userId'],
    },
  })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  @UseInterceptors(FileInterceptor('file', { storage: tempAudioStorage, limits: { fileSize: 15 * 1024 * 1024 } }))
  assessSpeak(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: SpeakEvaluationDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    // P2c: route MULTIPART — guard không đọc được body (multer chạy sau guard) → check TRONG handler.
    assertSelfOrThrow((req as Request & { user?: { sub?: string; role?: string } }).user, body.userId);
    const wantsStream = true;

    if (!wantsStream) {
      return null;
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

    this.evaluationService
      .assessSpeakStream(body, file, {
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

  @Post('roleplay')
  @ApiOperation({ summary: 'Evaluate roleplay (unscripted)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        userId: { type: 'string' },
        lessonId: { type: 'number' },
        progressId: { type: 'number' },
      },
      required: ['file', 'userId', 'lessonId'],
    },
  })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  @UseInterceptors(FileInterceptor('file', { storage: tempAudioStorage, limits: { fileSize: 15 * 1024 * 1024 } }))
  assessRoleplay(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: RoleplayEvaluationDto,
    @Req() req: Request,
  ) {
    // P2c: route MULTIPART — check ownership trong handler (multer parse sau guard).
    assertSelfOrThrow((req as Request & { user?: { sub?: string; role?: string } }).user, body.userId);
    return this.evaluationService.assessRoleplay(body, file);
  }

  @Post('demo')
  @ApiOperation({ summary: 'Evaluate demo (unscripted)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        userId: { type: 'string' },
      },
      required: ['file'],
    },
  })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  @UseInterceptors(FileInterceptor('file', { storage: tempAudioStorage, limits: { fileSize: 15 * 1024 * 1024 } }))
  assessDemo(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: DemoEvaluationDto,
    @Req() req: Request,
  ) {
    // P2c: route MULTIPART — check ownership trong handler (multer parse sau guard).
    assertSelfOrThrow((req as Request & { user?: { sub?: string; role?: string } }).user, body.userId);
    return this.evaluationService.assessDemo(body, file);
  }

  // @Post('folder')
  // @ApiOperation({ summary: 'Evaluate speak for folder' })
  // @ApiConsumes('multipart/form-data')
  // @ApiBody({
  //   schema: {
  //     type: 'object',
  //     properties: {
  //       file: { type: 'string', format: 'binary' },
  //       userId: { type: 'string' },
  //       folderId: { type: 'number' },
  //       referenceText: { type: 'string' },
  //       wordId: { type: 'number' },
  //     },
  //     required: ['file', 'userId', 'folderId', 'referenceText'],
  //   },
  // })
  // @ApiResponse({ status: 200, type: ApiResponseDto })
  // @UseInterceptors(FileInterceptor('file', { storage: tempAudioStorage, limits: { fileSize: 15 * 1024 * 1024 } }))
  // assessSpeakFolder(
  //   @UploadedFile() file: Express.Multer.File,
  //   @Body() body: SpeakEvaluationFolderDto,
  //   @Req() req: Request,
  //   @Res() res: Response,
  // ) {
  //   const wantsStream = true;

  //   if (!wantsStream) {
  //     return null;
  //   }

  //   res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  //   res.setHeader('Cache-Control', 'no-cache, no-transform');
  //   res.setHeader('Connection', 'keep-alive');
  //   res.setHeader('X-Accel-Buffering', 'no');
  //   res.flushHeaders?.();
  //   res.write(`: connected\n\n`);

  //   let closed = false;
  //   const onClose = () => {
  //     closed = true;
  //   };
  //   req.on('close', onClose);
  //   req.on('end', onClose);

  //   const sendEvent = (event: string, data: unknown) => {
  //     if (closed) return;
  //     res.write(`event: ${event}\n`);
  //     res.write(`data: ${JSON.stringify(data)}\n\n`);
  //   };

  //   this.evaluationService
  //     .assessSpeakFolderStream(body, file, {
  //       onEvaluation: (payload) => sendEvent('evaluation', payload),
  //       onCommentToken: (token) => sendEvent('comment', { token }),
  //       onCommentDone: (payload) => sendEvent('comment_done', payload),
  //     })
  //     .then(() => res.end())
  //     .catch((err) => {
  //       sendEvent('error', { message: err instanceof Error ? err.message : String(err) });
  //       res.end();
  //     });
  // }

  @Get('history')
  @ApiOperation({ summary: 'Get evaluation history with filters' })
  @ApiResponse({ status: 200, type: PaginatedResponseDto })
  listHistory(@Query() query: QueryEvaluationHistoryDto) {
    return this.evaluationHistoryService.listHistory(query);
  }

  @Get('history/summary')
  @ApiOperation({ summary: 'Get lesson evaluation summary' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  @UseGuards(SelfUserBodyGuard) // P2b: query.userId === sub
  getLessonSummary(@Query('userId') userId: string, @Query('lessonId') lessonId: string) {
    return this.evaluationHistoryService.getLessonSummary(userId, Number(lessonId));
  }

  @Get('history/:id')
  @ApiOperation({ summary: 'Get evaluation history detail' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  getHistoryDetail(@Param('id') id: string) {
    return this.evaluationHistoryService.getHistoryDetail(id);
  }
}
