import {
  Body,
  Controller,
  Delete,
  Get,
  Logger,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { responseSuccess } from '@share/utils/response-schema';
import { AuthGuard } from 'src/common/guards/auth.guard';
import {
  GetSpeakProgressDto,
  NextSpeakProgressDto,
  SaveSpeakProgressDto,
  SpeakProgressResponseDto,
} from '../dto/speak-progress.dto';
import {
  SpeakDetailQueryDto,
  SpeakDetailResponseDto,
  SpeakListResponseDto,
  SpeakQueryDTO,
} from '../dto/speak-response.dto';
import { SpeaksService } from '../services/speaks.service';
import { SpeakProgressService } from '../services/histories-speak.service';

@Controller('speak')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@ApiTags('Speaks')
export class SpeaksController {
  private logger = new Logger(SpeaksController.name);
  constructor(
    private speaksService: SpeaksService,
    private readonly speakProgressService: SpeakProgressService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  // @Get()
  // @ApiOperation({ summary: 'Lấy danh sách tất cả các bài luyện nói' }) // Mô tả ngắn
  // @ApiOkResponse({
  //   description: 'Trả về dữ liệu luyện nói đa ngôn ngữ thành công.',
  // })
  // @Get('')
  // @ApiOperation({ summary: 'Lấy danh sách tất cả các bài luyện nói' })
  // @ApiOkResponse({
  //   description: 'Trả về dữ liệu luyện nói đa ngôn ngữ thành công.',
  // })
  // @ApiQuery({
  //   name: 'userId',
  //   type: Number,
  //   required: false,
  //   description: 'ID của user',
  //   example: 123,
  // })
  // @ApiQuery({
  //   name: 'language',
  //   type: String,
  //   required: true,
  //   description: 'Ngôn ngữ (vi, en, ja, ...). Nếu không truyền sẽ lấy mặc định',
  //   example: 'en',
  // })
  // async findAllDataSpeak(@Query() _query: { userId: string; language: string }) {
  //   const filteredLevels = await this.speakCacheService.getSpeakData();
  //   return responseSuccess(filteredLevels);
  // }

  @Get('/all')
  @ApiOperation({ summary: 'Lấy danh sách tất cả các bài luyện nói' }) // Mô tả ngắn
  @ApiOkResponse({
    description: 'Trả về dữ liệu luyện nói đa ngôn ngữ thành công.',
    type: SpeakListResponseDto,
  })
  async getAllSpeaksLevel(@Query() query: SpeakQueryDTO) {
    const speaks = await this.speaksService.findAll(query);
    return responseSuccess(speaks);
  }

  // @Get('all-speaks')
  // @ApiOperation({ summary: 'Lấy danh sách tất cả các bài luyện nói' })
  // @ApiOkResponse({
  //   description: 'Trả về dữ liệu luyện nói đa ngôn ngữ thành công.',
  // })
  // @ApiQuery({
  //   name: 'userId',
  //   type: Number,
  //   required: false,
  //   description: 'ID của user',
  //   example: 123,
  // })
  // @ApiQuery({
  //   name: 'level',
  //   type: Number,
  //   required: false,
  //   description: 'Level of speak',
  //   example: Level.A1,
  // })
  // async findAllDataSpeakAll(@Query() query: { userId: string; level?: Level }) {
  //   if (query.level) {
  //     const dataSpeakWithLevelt = SpeakData.filter((item) => item.level == query.level);
  //     return responseSuccess(dataSpeakWithLevelt);
  //   }
  //   return responseSuccess(SpeakData);
  // }
  // @Get('/all-lessons')
  // @ApiOperation({ summary: 'Lấy danh sách lesson tất cả các bài luyện nói' })
  // @ApiOkResponse({
  //   description: 'Trả về dữ liệu luyện nói đa ngôn ngữ thành công.',
  // })
  // @ApiQuery({
  //   name: 'userId',
  //   type: Number,
  //   required: false,
  //   description: 'ID của user',
  //   example: 123,
  // })
  // async findAllSpeaksData() {
  //   try {
  //     return await this.speakCacheService.getSpeakData();
  //   } catch (error) {
  //     this.logger.log('Error call cache speak data: ', error);
  //     throw new InternalServerErrorException(`Error call data speak: ${error}`);
  //   }
  // }

  // @Get('/detail')
  // @ApiOperation({ summary: 'Get detail lesson speak' })
  // async findDetailSpeakData(@Query() query: GetSpeakDto) {
  //   try {
  //     return await this.speakCacheService.getSpeakDataDetail(query);
  //   } catch (error) {
  //     this.logger.log('Error call cache speak data detail: ', error);
  //     throw new InternalServerErrorException(`Error call data detail speak: ${error}`);
  //   }
  // }

  @Get('detail')
  @ApiOperation({ summary: 'Get detail lesson speak' })
  @ApiOkResponse({ type: SpeakDetailResponseDto })
  async getSpeakDetail(@Query() query: SpeakDetailQueryDto) {
    const detail = await this.speaksService.getDetail(query);
    return responseSuccess(detail);
  }

  @Get('progress')
  @ApiOperation({ summary: 'Get speak progress by user and lesson' })
  @ApiOkResponse({ type: SpeakProgressResponseDto })
  async getSpeakProgress(@Query() query: GetSpeakProgressDto) {
    const progress = await this.speaksService.getSpeakProgress(query.userId, query.lessonId);
    return responseSuccess(progress);
  }

  @Post('progress')
  @ApiOperation({ summary: 'Save speak practice progress (audio upload only)' })
  @ApiOkResponse({ type: SpeakProgressResponseDto })
  async saveSpeakProgress(@Body() body: SaveSpeakProgressDto) {
    const progress = await this.speaksService.saveSpeakPractice(
      body.userId,
      body.lessonId,
      body.wordId,
      body.voiceFileUrl,
      body.voiceFilePath,
    );
    return responseSuccess(progress);
  }

  @Post('progress/next')
  @ApiOperation({ summary: 'Finalize current speak word and move next' })
  @ApiOkResponse({ type: SpeakProgressResponseDto })
  async nextSpeakProgress(@Body() body: NextSpeakProgressDto) {
    const progress = await this.speaksService.confirmNextWord(
      body.userId,
      body.lessonId,
      body.wordId,
    );
    return responseSuccess(progress);
  }

  @Delete('/progress/:id')
  @ApiOperation({ summary: 'Reset progrese Speak by id' })
  async resetSpeak(@Param('id') id: number, @Query('userId') userId: string) {
    const result = await this.speakProgressService.reset(id, userId);
    // Reset Speak xoá raw evaluation_histories SPEAK nhưng KHÔNG đụng
    // user_evaluation_summaries → Home stale. Phát event recompute điểm Home.
    if (userId) this.eventEmitter.emit('user.summary.recompute', { userId });
    return result;
  }
}
