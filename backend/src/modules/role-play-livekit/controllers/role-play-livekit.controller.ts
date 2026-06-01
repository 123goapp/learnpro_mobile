import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { responseSuccess } from '@share/utils/response-schema';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { FilterDataDTO, ResultLessonDto } from '../dto/rolaplay-livekit.dto';
import { RoleplayLivekitService } from '../services/role-play-livekit.service';
import { ResumeService } from '@modules/history/services/resume.service';
import { RoleplayResumeQueryDto } from '../dto/roleplay-resume.dto';

@Controller('roleplay-livekit')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@ApiTags('Roleplay Livekit')
export class RoleplayLivekitController {
  constructor(
    private roleplayLivekitService: RoleplayLivekitService,
    private readonly resumeService: ResumeService,
  ) {}

  @Get('')
  @ApiOperation({ summary: 'Get all roleplay data and banner' })
  @ApiQuery({ name: 'category', required: false, type: String })
  @ApiQuery({ name: 'keyword', required: false, type: String })
  async getAllDataRoleplayAndBanner(@Query() query: FilterDataDTO) {
    return responseSuccess({
      datas: await this.roleplayLivekitService.getAllDataRoleplay(query),
    });
  }

  @Get('/detail')
  @ApiOperation({ summary: 'Get detail Roleplay data' })
  @ApiQuery({ name: 'lessonId', required: false, type: Number })
  async getDetailRoleplayData(@Query() query: { lessonId: number }) {
    return responseSuccess(await this.roleplayLivekitService.getLessonDetail(query.lessonId));
  }

  @Post('/result')
  @ApiOperation({ summary: 'Result detail roleplay lesson' })
  @ApiBody({ type: ResultLessonDto })
  @ApiResponse({
    status: 201,
    description: 'Result of the lesson',
    schema: {
      example: {
        completionStatus: true,
        messageCounted: 10,
        progressMessages: [],
      },
    },
  })
  async getResultLesson(@Body() data: ResultLessonDto) {
    return responseSuccess(
      await this.roleplayLivekitService.resultLesson(data.userId, data.roleplayId),
    );
  }

  @Get('/resume')
  @ApiOperation({ summary: 'Resume latest roleplay AI response after interruption' })
  @ApiQuery({ name: 'userId', required: true, type: String })
  @ApiQuery({ name: 'lessonId', required: true, type: Number })
  async resumeRoleplay(@Query() query: RoleplayResumeQueryDto) {
    const resumeState = await this.resumeService.getRoleplayResumeState(
      query.userId,
      query.lessonId,
    );
    return responseSuccess(resumeState);
  }
}
