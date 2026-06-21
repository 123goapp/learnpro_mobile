import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { convertCsvToRoleplayJson } from '@share/utils/export-json.roleplay.util';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { AdminGuard } from 'src/common/guards/admin.guard';
import { RoleplaySeederService } from '../services/seeding-roleplay.service';

@Controller('seed-roleplay-livekit')
@ApiTags('Seed Roleplay Livekit')
@ApiBearerAuth()
@UseGuards(AuthGuard, AdminGuard) // P2c: admin-only (import = clear ROLEPLAY and insert)
export class SeedRoleplayLivekitController {
  constructor(private seedingRoleplayService: RoleplaySeederService) {}

  @Get('/json')
  @ApiOperation({ summary: 'Export roleplay CSV to JSON' })
  @ApiOkResponse({ description: 'Roleplay JSON' })
  async exportCSVToJsonRoleplay() {
    return await convertCsvToRoleplayJson(
      '/home/piincode/Desktop/ProxProject/learn-pro/data/Roleplay_LearnPro.csv',
    );
  }

  @Post('/import-json')
  @ApiOperation({ summary: 'Import roleplay JSON (clear ROLEPLAY and insert)' })
  @ApiOkResponse({ description: 'Imported roleplay JSON' })
  async importDataRoleplayWithJson() {
    return await this.seedingRoleplayService.importFromJson();
  }

  @Post('/media')
  async seedMediaRoleplay() {
    await this.seedingRoleplayService.seedMedia();
    return 0;
  }

  @Post('/voice')
  async seedVoiceRoleplay() {
    // character entity removed
  }
}
