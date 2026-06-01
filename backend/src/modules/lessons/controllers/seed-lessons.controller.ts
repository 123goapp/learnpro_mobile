import { Controller, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { convertCsvToLearnJson } from '@share/utils/export-json.learning.utils';
import { SeedLessonsService } from '../services/seed-lessons.service';

@ApiTags('Seed Lessons  - For Development Only')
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
