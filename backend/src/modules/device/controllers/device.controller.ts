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
import { CreateDeviceDto } from '../dtos/create-device.dto';
import { UpdateDeviceDto } from '../dtos/update-device.dto';
import { QueryDeviceDto } from '../dtos/query-device.dto';
import { DeviceService } from '../services/device.service';

@ApiTags('devices')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('devices')
export class DeviceController {
  constructor(private readonly deviceService: DeviceService) {}

  @Post()
  @ApiOperation({ summary: 'Create device' })
  @ApiResponse({ status: 201, type: ApiResponseDto })
  create(@Body() payload: CreateDeviceDto) {
    return this.deviceService.create(payload);
  }

  @Get()
  @ApiOperation({ summary: 'Get devices with pagination' })
  @ApiResponse({ status: 200, type: PaginatedResponseDto })
  findAll(@Query() query: QueryDeviceDto) {
    return this.deviceService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get device by id' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  findOne(@Param('id') id: string) {
    return this.deviceService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update device' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  update(@Param('id') id: string, @Body() payload: UpdateDeviceDto) {
    return this.deviceService.update(id, payload);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete device' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  remove(@Param('id') id: string) {
    return this.deviceService.remove(id);
  }
}
