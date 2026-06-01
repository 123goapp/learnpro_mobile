import { Body, Controller, Get, Header, Post, Query, Res } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { responseSuccess } from '@share/utils/response-schema';
import { Response } from 'express';
import { CreateTimeConnectLivekitDto } from '../dtos/create-time-connect-livekit.dto';
import { CreateTimeResponseLivekitDto } from '../dtos/create-time-response-livekit.dto';
import { QueryTimeLivekitDto } from '../dtos/query-time-livekit.dto';
import { TrackingServerService } from '../services/tracking-server.service';

@ApiTags('Tracking Server')
@ApiQuery({ name: 'userId', required: false })
@ApiQuery({ name: 'typeLivekit', required: false })
@ApiQuery({ name: 'paymentStatus', required: false })
@ApiQuery({ name: 'isError', required: false, type: Boolean })
@ApiQuery({ name: 'fromDate', required: false })
@ApiQuery({ name: 'toDate', required: false })
@Controller('tracking-server')
export class TrackingServerController {
  constructor(private readonly trackingServerService: TrackingServerService) {}

  @Post('time-connect')
  @ApiOperation({ summary: 'Create time connect livekit tracking' })
  @ApiBody({ type: CreateTimeConnectLivekitDto })
  async createTimeConnect(@Body() payload: CreateTimeConnectLivekitDto) {
    const data = await this.trackingServerService.createTimeConnect(payload);
    return responseSuccess(data);
  }

  @Post('time-response')
  @ApiOperation({ summary: 'Create time response livekit tracking' })
  @ApiBody({ type: CreateTimeResponseLivekitDto })
  async createTimeResponse(@Body() payload: CreateTimeResponseLivekitDto) {
    const data = await this.trackingServerService.createTimeResponse(payload);
    return responseSuccess(data);
  }

  @Get('time-connect')
  @ApiOperation({ summary: 'Get paginated time connect tracking list' })
  async listTimeConnect(@Query() query: QueryTimeLivekitDto) {
    const data = await this.trackingServerService.listTimeConnect(query);
    return responseSuccess(data);
  }

  @Get('time-response')
  @ApiOperation({ summary: 'Get paginated time response tracking list' })
  async listTimeResponse(@Query() query: QueryTimeLivekitDto) {
    const data = await this.trackingServerService.listTimeResponse(query);
    return responseSuccess(data);
  }

  @Get('time-connect/export')
  @ApiOperation({ summary: 'Export time connect tracking to CSV' })
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async exportTimeConnect(@Query() query: QueryTimeLivekitDto, @Res() res: Response) {
    const file = await this.trackingServerService.exportTimeConnect(query);
    res.setHeader('Content-Disposition', 'attachment; filename="time-connect-livekit.csv"');
    res.send(file);
  }

  @Get('time-response/export')
  @ApiOperation({ summary: 'Export time response tracking to CSV' })
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async exportTimeResponse(@Query() query: QueryTimeLivekitDto, @Res() res: Response) {
    const file = await this.trackingServerService.exportTimeResponse(query);
    res.setHeader('Content-Disposition', 'attachment; filename="time-response-livekit.csv"');
    res.send(file);
  }
}
