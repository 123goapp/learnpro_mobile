import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { responseSuccess } from '@share/utils/response-schema';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { AdminGuard } from 'src/common/guards/admin.guard';
import { ImportSpeakJsonDto } from '../dto/seed-speak.dto';
import { SeedSpeakService } from '../services/seed-speak.service';

@Controller('speak/seed')
@ApiBearerAuth()
@UseGuards(AuthGuard, AdminGuard) // P2c: admin-only (import = replace ALL speak data)
@ApiTags('Seed Speak')
export class SeedSpeakController {
  constructor(private readonly seedSpeakService: SeedSpeakService) {}

  @Post('import')
  @ApiOperation({ summary: 'Import speak JSON and replace all SPEAK data' })
  @ApiOkResponse({ description: 'Imported speak json' })
  async importSpeakJson(@Body() body: ImportSpeakJsonDto) {
    const result = await this.seedSpeakService.importFromJson(body);
    return responseSuccess(result);
  }

  @Post('import-csv')
  @ApiOperation({ summary: 'Import speak CSV and replace all SPEAK data' })
  @ApiOkResponse({ description: 'Imported speak csv' })
  async importSpeakCsv() {
    const result = await this.seedSpeakService.importFromCsv({
      filePath:
        '/home/piincode/Desktop/ProxProject/learn-pro/data/Copy of room_cards_EN_final (2).xlsx - 🎤 Speak Practice (1).csv',
    });
    return responseSuccess(result);
  }
}
