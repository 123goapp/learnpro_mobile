import {
  BadRequestException,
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
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../common/guards/auth.guard';
import { SelfUserBodyGuard } from '../../../common/guards/self-user-body.guard';
import { FolderService } from '../services/folder.service';
import { CreateFolderDto } from '../dtos/create-folder.dto';
import { UpdateFolderDto } from '../dtos/update-folder.dto';
import { QueryFolderDto } from '../dtos/query-folder.dto';
import { AddFolderItemEntryDto } from '../dtos/add-folder-item.dto';

@ApiTags('folders')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('folders')
export class FolderController {
  constructor(private readonly folderService: FolderService) {}

  @Post()
  @UseGuards(SelfUserBodyGuard) // P2b: body.userId === sub
  @ApiOperation({ summary: 'Create folder' })
  @ApiResponse({ status: 201 })
  create(@Body() payload: CreateFolderDto) {
    return this.folderService.create(payload);
  }

  @Get()
  @ApiOperation({ summary: 'Get folders' })
  @ApiResponse({ status: 200 })
  findAll(@Query() query: QueryFolderDto) {
    return this.folderService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get folder detail' })
  @ApiResponse({ status: 200 })
  findOne(@Param('id') id: string, @Query('userId') userId?: string) {
    return this.folderService.findOne(id, userId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update folder' })
  @ApiResponse({ status: 200 })
  update(@Param('id') id: string, @Body() payload: UpdateFolderDto) {
    return this.folderService.update(id, payload);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete folder' })
  @ApiResponse({ status: 200 })
  remove(@Param('id') id: string) {
    return this.folderService.remove(id);
  }

  @Post(':id/items')
  @UseGuards(SelfUserBodyGuard) // P2b: query.userId === sub
  @ApiOperation({ summary: 'Add item to folder' })
  @ApiBody({ type: AddFolderItemEntryDto, isArray: true })
  @ApiResponse({ status: 200 })
  addItem(
    @Param('id') id: string,
    @Query('userId') userId: string,
    @Body() payload: AddFolderItemEntryDto[],
  ) {
    if (!userId) {
      throw new BadRequestException('userId is required');
    }
    if (!Array.isArray(payload) || payload.length === 0) {
      throw new BadRequestException('Expected a non-empty array of items');
    }
    return this.folderService.addItemsBatch(id, userId, payload);
  }

  @Get(':id/items')
  @ApiOperation({ summary: 'List folder items' })
  @ApiResponse({ status: 200 })
  listItems(@Param('id') id: string, @Query('userId') userId?: string) {
    return this.folderService.listItems(id, { userId });
  }

  @Delete(':id/items/:itemId')
  @UseGuards(SelfUserBodyGuard) // P2b: query.userId === sub
  @ApiOperation({ summary: 'delete item of folder' })
  @ApiResponse({ status: 200 })
  removeItem(
    @Param('id') id: number,
    @Query('userId') userId: string,
    @Param('itemId') itemId: number,
  ) {
    if (!userId) {
      throw new BadRequestException('userId is required');
    }

    return this.folderService.removeItem(id, userId, itemId);
  }
}
