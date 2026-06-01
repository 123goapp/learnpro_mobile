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
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { responseSuccess } from '@share/utils/response-schema';
import { AuthGuard } from 'src/common/guards/auth.guard';
import {
  CreateCustomRoleplayDto,
  QueryCustomRoleplayDto,
  UpdateCustomRoleplayDto,
} from '../dto/custom-roleplay.dto';
import { CustomRoleplayService } from '../services/custom-roleplay.service';

@Controller('roleplay-livekit/custom')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@ApiTags('Roleplay Custom')
export class CustomRoleplayController {
  constructor(private readonly customRoleplayService: CustomRoleplayService) {}

  @Post()
  @ApiOperation({ summary: 'Create custom roleplay (GPT tasks + icon)' })
  @ApiOkResponse({ description: 'Custom roleplay created' })
  async create(@Body() body: CreateCustomRoleplayDto) {
    const data = await this.customRoleplayService.createCustom(body);
    return responseSuccess(data);
  }

  @Get()
  @ApiOperation({ summary: 'List custom roleplays by user' })
  @ApiOkResponse({ description: 'Custom roleplay list' })
  async list(@Query() query: QueryCustomRoleplayDto) {
    const data = await this.customRoleplayService.listCustom(query);
    return responseSuccess(data);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get custom roleplay detail' })
  @ApiOkResponse({ description: 'Custom roleplay detail' })
  async detail(@Param('id') id: string, @Query('userId') userId: string) {
    const data = await this.customRoleplayService.getCustomDetail(Number(id), userId);
    return responseSuccess(data);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update custom roleplay (regenerate tasks/icon if needed)' })
  @ApiOkResponse({ description: 'Custom roleplay updated' })
  async update(
    @Param('id') id: string,
    @Query('userId') userId: string,
    @Body() body: UpdateCustomRoleplayDto,
  ) {
    const data = await this.customRoleplayService.updateCustom(Number(id), userId, body);
    return responseSuccess(data);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete custom roleplay' })
  @ApiOkResponse({ description: 'Custom roleplay deleted' })
  async remove(@Param('id') id: string, @Query('userId') userId: string) {
    const data = await this.customRoleplayService.deleteCustom(Number(id), userId);
    return responseSuccess(data);
  }
}
