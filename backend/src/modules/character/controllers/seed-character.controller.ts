import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { AdminGuard } from 'src/common/guards/admin.guard';
import { responseSuccess } from '@share/utils/response-schema';
import { ImportCharacterCsvDto, ImportCharacterJsonDto } from '../dtos/seed-character.dto';
import { SeedCharacterService } from '../services/seed-character.service';

@Controller('characters/seed')
@ApiBearerAuth()
@UseGuards(AuthGuard, AdminGuard) // P2c: admin-only (import = replace ALL character data)
@ApiTags('Seed Character')
export class SeedCharacterController {
  constructor(private readonly seedCharacterService: SeedCharacterService) {}

  @Post('import')
  @ApiOperation({ summary: 'Import character JSON and replace all character data' })
  @ApiOkResponse({ description: 'Imported character json' })
  async importCharacterJson(@Body() body: ImportCharacterJsonDto) {
    const result = await this.seedCharacterService.importFromJson(body);
    return responseSuccess(result);
  }

  @Post('import-csv')
  @ApiOperation({ summary: 'Import character CSV and replace all character data' })
  @ApiOkResponse({ description: 'Imported character csv' })
  async importCharacterCsv(@Body() body: ImportCharacterCsvDto = {}) {
    const result = await this.seedCharacterService.importFromCsv({
      filePath:
        '/home/piincode/Desktop/ProxProject/learn-pro/data/Copy of LearnPro_Voice_Tutor_V1.0 - Sheet1 (2).csv',
    });
    return responseSuccess(result);
  }
}
