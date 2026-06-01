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
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { PaginatedResponseDto } from '../../../common/dto/paginated-response.dto';
import { CreateFeedbackDto } from '../dtos/create-feedback.dto';
import { UpdateFeedbackDto } from '../dtos/update-feedback.dto';
import { QueryFeedbackDto } from '../dtos/query-feedback.dto';
import { FeedbackService } from '../services/feedback.service';

@ApiTags('feedbacks')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('feedbacks')
export class FeedbackController {
  constructor(private readonly feedbackService: FeedbackService) {}

  @Post()
  @ApiOperation({ summary: 'Create feedback' })
  @ApiResponse({ status: 201, type: ApiResponseDto })
  create(@Body() payload: CreateFeedbackDto) {
    return this.feedbackService.create(payload);
  }

  @Get()
  @ApiOperation({ summary: 'Get feedbacks with pagination' })
  @ApiResponse({ status: 200, type: PaginatedResponseDto })
  findAll(@Query() query: QueryFeedbackDto) {
    return this.feedbackService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get feedback by id' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  findOne(@Param('id') id: string) {
    return this.feedbackService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update feedback' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  update(@Param('id') id: string, @Body() payload: UpdateFeedbackDto) {
    return this.feedbackService.update(id, payload);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete feedback' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  remove(@Param('id') id: string) {
    return this.feedbackService.remove(id);
  }
}
