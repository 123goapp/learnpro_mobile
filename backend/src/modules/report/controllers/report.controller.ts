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
import { CreateReportDto } from '../dtos/create-report.dto';
import { UpdateReportDto } from '../dtos/update-report.dto';
import { QueryReportDto } from '../dtos/query-report.dto';
import { ReportService } from '../services/report.service';

@ApiTags('reports')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('reports')
export class ReportController {
  constructor(private readonly reportService: ReportService) {}

  @Post()
  @ApiOperation({ summary: 'Create report' })
  @ApiResponse({ status: 201, type: ApiResponseDto })
  create(@Body() payload: CreateReportDto) {
    return this.reportService.create(payload);
  }

  @Get()
  @ApiOperation({ summary: 'Get reports with pagination' })
  @ApiResponse({ status: 200, type: PaginatedResponseDto })
  findAll(@Query() query: QueryReportDto) {
    return this.reportService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get report by id' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  findOne(@Param('id') id: string) {
    return this.reportService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update report' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  update(@Param('id') id: string, @Body() payload: UpdateReportDto) {
    return this.reportService.update(id, payload);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete report' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  remove(@Param('id') id: string) {
    return this.reportService.remove(id);
  }
}
