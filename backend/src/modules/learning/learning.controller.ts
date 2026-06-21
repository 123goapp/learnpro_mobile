import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  InternalServerErrorException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiHeader,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { promises as fs } from 'fs';
import path from 'path';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { SelfUserBodyGuard } from 'src/common/guards/self-user-body.guard';
import { IRootLearning } from 'src/database/seeds/dto/learning-path.interfaces';
import { IResponse, responseSuccess } from '../../share/utils/response-schema';
import { LearningQueryDto } from './dtos/learning.dto';
import { LearningResumeQueryDto } from './dtos/learning-resume.dto';
import { LearningLesson } from './entities/lesson.entity';
import { ILearningResponse } from './interfaces/learning.interface';
import { LearningService } from './services/learning.service';
import { ResumeService } from '@modules/history/services/resume.service';
import { HintLearningService } from './services/hint.service';
import { HintDemoDto } from './dtos/hint.dto';

@ApiTags('Learning')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('learning')
export class LearningController {
  constructor(
    private readonly learningService: LearningService,
    private readonly resumeService: ResumeService,
    private readonly hintService: HintLearningService,
  ) {}
  // @Post('imports-from-local-file')
  // @ApiOperation({
  //   summary: 'Import learning data from a local JSON file on the server',
  // })
  // @ApiResponse({
  //   status: 201,
  //   description: 'The learning data has been successfully imported.',
  // })
  // async importFromLocalFile(
  //   @Body() data: { nativeLangue: string; language: string },
  // ): Promise<IResponse<void>> {
  //   const fileName = 'learning_path_export.json';
  //   const filePath = path.join(
  //     '/home/piincode/Desktop/ProxProject/ailearn/src/database/seeds/data.lesson-learning.json',
  //   );
  //   let fileContent: string;
  //   let jsonData: IRootLearning;
  //   try {
  //     fileContent = await fs.readFile(filePath, 'utf-8');
  //   } catch (error) {
  //     throw new InternalServerErrorException(`Could not read file: ${fileName}`);
  //   }

  //   try {
  //     jsonData = JSON.parse(fileContent);
  //   } catch (error) {
  //     throw new BadRequestException('File is not a valid JSON.');
  //   }

  //   await this.learningService.importData(jsonData, data.nativeLangue, data.language);
  //   return responseSuccess(undefined);
  // }

  @Post('step-content')
  @ApiOperation({
    summary: 'Import learning data from a local JSON file on the server',
  })
  @ApiResponse({
    status: 201,
    description: 'The learning data has been successfully imported.',
  })
  async importFromLocalFileStepContent(
    @Body() data: { nativeLangue: string; language: string },
  ): Promise<IResponse<void>> {
    const fileName = 'learning_path_export.json';

    const filePath = path.join(
      '/home/piincode/Desktop/ProxProject/ailearn-v2/src/database/seeds/data-lesson-learning-ar.json',
    );
    let fileContent: string;
    let jsonData: IRootLearning;
    try {
      fileContent = await fs.readFile(filePath, 'utf-8');
    } catch (error) {
      throw new InternalServerErrorException(`Could not read file: ${fileName}`);
    }

    try {
      jsonData = JSON.parse(fileContent);
    } catch (error) {
      throw new BadRequestException('File is not a valid JSON.');
    }

    await this.learningService.upsertStepContents(jsonData, data.nativeLangue, data.language);
    return responseSuccess(undefined);
  }

  @Get('')
  @ApiOperation({ summary: 'Get a list of all learning entries' })
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved the list of learning entries.',
  })
  async findAll(@Query() query: LearningQueryDto): Promise<IResponse<ILearningResponse[]>> {
    const learningList = await this.learningService.findAllLevel(query);
    return responseSuccess(learningList);
  }

  @Get('lesson/:id')
  @ApiOperation({ summary: 'Get a specific learning entry by ID' })
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved the learning entry.',
  })
  @ApiHeader({
    name: 'x-native-language',
    description: 'Language code for filtering lessons (e.g., "en", "vi")',
    required: false,
  })
  async findOne(@Param('id') id: number): Promise<IResponse<LearningLesson>> {
    const learningEntry = await this.learningService.findLessonById(id);
    return responseSuccess(learningEntry);
  }

  @Get('resume')
  @ApiOperation({ summary: 'Resume latest learning AI response after interruption' })
  @ApiResponse({
    status: 200,
    description: 'Returns latest AI messages for the latest user turn if resumable.',
  })
  @UseGuards(SelfUserBodyGuard) // P2b: query.userId === sub
  async resumeLearning(@Query() query: LearningResumeQueryDto): Promise<IResponse<unknown>> {
    const resumeState = await this.resumeService.getLearningResumeState(
      query.userId,
      query.lessonId,
    );
    return responseSuccess(resumeState);
  }

  @Get('/detail/unit/:id')
  @ApiOperation({ summary: 'Get a specific learning entry by ID' })
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved the learning entry.',
  })
  async detailWholeLessonInUnitById(
    @Param('id') id: number,
  ): Promise<
    IResponse<{ words: { text: string; ipa: string }[]; speaks: { text: string; ipa: string }[] }>
  > {
    const learningEntry = await this.learningService.findWholeLessonInUnitById(id);
    return responseSuccess(learningEntry);
  }

  @Delete()
  @ApiOperation({ summary: 'Delete a specific learning entry by ID' })
  @ApiResponse({
    status: 200,
    description: 'Successfully deleted the learning entry.',
  })
  async remove(): Promise<IResponse<{ deleted: boolean }>> {
    await this.learningService.remove();
    return responseSuccess({ deleted: true });
  }

  @Post('/demo')
  @ApiOperation({ summary: 'Hint Demo' })
  @ApiBody({ type: HintDemoDto })
  @ApiResponse({
    status: 201,
    description: 'Create hint demo successfully',
    schema: {
      example: {
        success: true,
        message: 'Success',
        data: {
          hint: 'You can say: Nice to meet you too.',
        },
      },
    },
  })
  @UseGuards(SelfUserBodyGuard) // P2b: data.userId === sub
  async hintDemo(@Body() data: HintDemoDto) {
    return responseSuccess(await this.hintService.hintDemo(data.userId, data.aiMessage));
  }

  @Post('hint/:id')
  @ApiOperation({ summary: 'Hint learning' })
  @UseGuards(SelfUserBodyGuard) // P2b: query.userId === sub (chặn hint AI hộ người khác)
  async hint(@Param('id') lessonId: number, @Query('userId') userId: string) {
    return responseSuccess(await this.hintService.hintLearning(userId, lessonId));
  }
}
