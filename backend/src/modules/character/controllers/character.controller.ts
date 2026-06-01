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
import { Public } from '../../../common/decorators/public.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { PaginatedResponseDto } from '../../../common/dto/paginated-response.dto';
import { CreateCharacterDto } from '../dtos/create-character.dto';
import { UpdateCharacterDto } from '../dtos/update-character.dto';
import { QueryCharacterDto } from '../dtos/query-character.dto';
import { PurchaseCharacterDto } from '../dtos/purchase-character.dto';
import { SelectCharacterDto } from '../dtos/select-character.dto';
import { CharacterService } from '../services/character.service';

@ApiTags('characters')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('characters')
export class CharacterController {
  constructor(private readonly characterService: CharacterService) {}

  @Post()
  @ApiOperation({ summary: 'Create character' })
  @ApiResponse({ status: 201, type: ApiResponseDto })
  create(@Body() payload: CreateCharacterDto) {
    return this.characterService.create(payload);
  }

  @Public()
  @Get()
  @ApiOperation({ summary: 'Get characters with pagination' })
  @ApiResponse({ status: 200, type: PaginatedResponseDto })
  findAll(@Query() query: QueryCharacterDto) {
    return this.characterService.findAll(query);
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Get character by id' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  findOne(@Param('id') id: string) {
    return this.characterService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update character' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  update(@Param('id') id: string, @Body() payload: UpdateCharacterDto) {
    return this.characterService.update(id, payload);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete character' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  remove(@Param('id') id: string) {
    return this.characterService.remove(id);
  }

  @Post(':id/purchase')
  @ApiOperation({ summary: 'Purchase character (returns selected-character payload)' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  purchase(@Param('id') id: string, @Body() payload: PurchaseCharacterDto) {
    return this.characterService.purchase(id, payload);
  }

  @Post(':id/select')
  @ApiOperation({ summary: 'Select character (auto-assign free characters)' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  select(@Param('id') id: string, @Body() payload: SelectCharacterDto) {
    return this.characterService.select(id, payload);
  }
}
