import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../common/guards/auth.guard';
import { SelfUserGuard } from '../../../common/guards/self-user.guard';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { PaginatedResponseDto } from '../../../common/dto/paginated-response.dto';
import { CreateSurveyDto } from '../dtos/create-survey.dto';
import { UpdateSurveyDto } from '../dtos/update-survey.dto';
import { UpdateSurveyProfileDto } from '../dtos/update-survey-profile.dto';
import { QuerySurveyDto } from '../dtos/query-survey.dto';
import { SurveyService } from '../services/survey.service';

@ApiTags('surveys')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('surveys')
export class SurveyController {
  constructor(private readonly surveyService: SurveyService) {}

  @Post()
  @ApiOperation({ summary: 'Create survey' })
  @ApiResponse({ status: 201, type: ApiResponseDto })
  create(@Body() payload: CreateSurveyDto) {
    return this.surveyService.create(payload);
  }

  @Get()
  @ApiOperation({ summary: 'Get surveys with pagination' })
  @ApiResponse({ status: 200, type: PaginatedResponseDto })
  findAll(@Query() query: QuerySurveyDto) {
    return this.surveyService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get survey by id' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  findOne(@Param('id') id: string) {
    return this.surveyService.findOne(id);
  }

  @Get('user/:userId')
  @ApiOperation({ summary: 'Get survey by userId' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  @UseGuards(SelfUserGuard) // P2: survey của CHÍNH mình
  findByUserId(@Param('userId') userId: string) {
    return this.surveyService.findByUserId(userId);
  }

  @Patch('user/:userId/combined')
  @ApiOperation({ summary: 'Update survey and profile (combined)' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  @UseGuards(SelfUserGuard) // P2: chỉ sửa survey+profile của CHÍNH mình
  update(@Param('userId') userId: string, @Body() payload: UpdateSurveyProfileDto) {
    return this.surveyService.update(userId, payload);
  }

  @Post('/create-plan/:userId')
  @ApiOperation({ summary: 'Create plan for user' })
  @ApiResponse({ status: 200 })
  @UseGuards(SelfUserGuard) // P2: tạo plan cho CHÍNH mình
  createPlan(@Param('userId') userId: string) {
    return this.surveyService.createPlan(userId);
  }

  @Patch('user/:userId')
  @ApiOperation({ summary: 'Update survey by userId' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  @UseGuards(SelfUserGuard) // P2: chỉ sửa survey của CHÍNH mình
  updateByUserId(@Param('userId') userId: string, @Body() payload: UpdateSurveyDto) {
    return this.surveyService.updateByUserId(userId, payload);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete survey' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  remove(@Param('id') id: string) {
    return this.surveyService.remove(id);
  }
}
