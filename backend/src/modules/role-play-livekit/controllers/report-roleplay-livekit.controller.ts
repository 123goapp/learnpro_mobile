import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { FilterReportRoleplayDTO } from '../dto/report-roleplay-livekit.dto';
import { TypeReportRoleplayENUM } from '../enum/roleplay.enum';
import { ReportRoleplayLivekitService } from '../services/report-roleplay.service';

@Controller('report-roleplay')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@ApiTags('Report Roleplay Livekit')
export class ReportRoleplayLivekitController {
  constructor(private readonly reportRoleplayLivekitService: ReportRoleplayLivekitService) {}

  /**
   * CREATE REPORT
   */
  // @Post()
  // @ApiOperation({
  //   summary: 'Create report for roleplay conversation',
  // })
  // @ApiBody({
  //   type: ReportRoleplayDTO,
  // })
  // @ApiResponse({
  //   status: 201,
  //   description: 'Report created successfully',
  // })
  // async createReportRoleplay(@Body() body: ReportRoleplayDTO) {
  //   return this.reportRoleplayLivekitService.createReportRoleplay(body);
  // }

  /**
   * GET LIST REPORT
   */
  @Get()
  @ApiOperation({
    summary: 'Get list roleplay reports with filters',
  })
  @ApiQuery({
    name: 'userId',
    required: false,
    type: Number,
  })
  @ApiQuery({
    name: 'appVersion',
    required: false,
    type: String,
  })
  @ApiQuery({
    name: 'country',
    required: false,
    type: String,
  })
  @ApiQuery({
    name: 'deviceType',
    required: false,
    type: String,
    example: 'IOS',
  })
  @ApiQuery({
    name: 'fromDate',
    required: false,
    type: String,
    example: '2026-03-01',
  })
  @ApiQuery({
    name: 'toDate',
    required: false,
    type: String,
    example: '2026-03-10',
  })
  @ApiQuery({
    name: 'isLessonDone',
    required: false,
  })
  @ApiQuery({
    name: 'roleplayId',
    required: false,
    type: Number,
  })
  @ApiQuery({
    name: 'typeReport',
    required: false,
    enum: TypeReportRoleplayENUM,
  })
  @ApiResponse({
    status: 200,
    description: 'List of reports',
  })
  async getListReportRoleplay(@Query() query: FilterReportRoleplayDTO) {
    return this.reportRoleplayLivekitService.getListReportRoleplay(query);
  }
}
