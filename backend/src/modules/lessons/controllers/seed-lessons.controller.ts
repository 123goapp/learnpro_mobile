import { Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { convertCsvToLearnJson } from '@share/utils/export-json.learning.utils';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { AdminGuard } from 'src/common/guards/admin.guard';
import { SeedLessonsService } from '../services/seed-lessons.service';

// P2c 2026-06-21: TRƯỚC HOÀN TOÀN HỞ (không guard) → bất kỳ ai POST cũng wipe/import giáo trình. Khoá admin-only.
@ApiTags('Seed Lessons  - For Development Only')
@ApiBearerAuth()
@UseGuards(AuthGuard, AdminGuard)
@Controller('seed-lessons')
export class SeedLessonsController {
  constructor(private readonly seedLessonsService: SeedLessonsService) {}

  @Post('extract-csv')
  async extractLessonsFromCSV() {
    return await convertCsvToLearnJson(
      'C:\\Users\\ADMIN\\Documents\\ProxProject\\learn-pro\\data\\Copy of LINAOI_B1_LearningPath - 📚 Catalog Bài Học.csv',
    );
  }

  @Post('import-data')
  async importDataLessons() {
    return await this.seedLessonsService.importDataLessons();
  }
}
