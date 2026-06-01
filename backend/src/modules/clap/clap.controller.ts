import { ApiTags, ApiResponse, ApiOperation } from '@nestjs/swagger';
import { IResponse, responseSuccess } from '../../share/utils/response-schema';
import { ClapQueryDto, CreateClapDto, UpdateClapDto } from './dtos/clap.dto';
import { Response } from 'express';
import { Controller, Get, Post, Body, Param, Delete, Put, Res, Query } from '@nestjs/common';
import { Clap } from './entities/clap.entity';
import { ClapService } from './services/clap.service';

@ApiTags('Clap')
@Controller('clap')
export class ClapController {
  constructor(private readonly clapService: ClapService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new clap entry' })
  @ApiResponse({
    status: 201,
    description: 'The clap has been successfully created.',
  })
  async create(@Body() createClapDto: CreateClapDto): Promise<IResponse<Clap>> {
    const newClap = await this.clapService.create(createClapDto);
    return responseSuccess(newClap);
  }

  @Get()
  @ApiOperation({ summary: 'Get a list of all clap entries' })
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved the list of clap entries.',
  })
  async findAll(@Res() res: Response, @Query() query: ClapQueryDto): Promise<void> {
    const translateList = await this.clapService.findAll(query);
    if (query.exportCsv && translateList.length > 0) {
      return this.clapService.exportFile(translateList, res);
    }
    res.status(200).json(responseSuccess(translateList));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a specific clap entry by ID' })
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved the clap entry.',
  })
  async findOne(@Param('id') id: number): Promise<IResponse<Clap>> {
    const clap = await this.clapService.findOne(id);
    return responseSuccess(clap);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a specific clap entry by ID' })
  @ApiResponse({
    status: 200,
    description: 'Successfully updated the clap entry.',
  })
  async update(
    @Param('id') id: number,
    @Body() updateClapDto: UpdateClapDto,
  ): Promise<IResponse<Clap>> {
    const updatedClap = await this.clapService.update(id, updateClapDto);
    return responseSuccess(updatedClap);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a specific clap entry by ID' })
  @ApiResponse({
    status: 200,
    description: 'Successfully deleted the clap entry.',
  })
  async remove(@Param('id') id: number): Promise<IResponse<{ deleted: boolean }>> {
    await this.clapService.remove(id);
    return responseSuccess({ deleted: true });
  }
}
