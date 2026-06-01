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
import { CreateSessionDto } from '../dtos/create-session.dto';
import { UpdateSessionDto } from '../dtos/update-session.dto';
import { QuerySessionDto } from '../dtos/query-session.dto';
import { SessionService } from '../services/session.service';

@ApiTags('sessions')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('sessions')
export class SessionController {
  constructor(private readonly sessionService: SessionService) {}

  @Post()
  @ApiOperation({ summary: 'Create session' })
  @ApiResponse({ status: 201, type: ApiResponseDto })
  create(@Body() payload: CreateSessionDto) {
    return this.sessionService.create(payload);
  }

  @Get()
  @ApiOperation({ summary: 'Get sessions with pagination' })
  @ApiResponse({ status: 200, type: PaginatedResponseDto })
  findAll(@Query() query: QuerySessionDto) {
    return this.sessionService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get session by id' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  findOne(@Param('id') id: string) {
    return this.sessionService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update session' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  update(@Param('id') id: string, @Body() payload: UpdateSessionDto) {
    return this.sessionService.update(id, payload);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete session' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  remove(@Param('id') id: string) {
    return this.sessionService.remove(id);
  }
}
