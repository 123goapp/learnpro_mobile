import { ApiProperty } from '@nestjs/swagger';
import { CategoryRoleplay } from '../entities/category-roleplay.entity';

export class SeedRoleplayImportDto {
  @ApiProperty({ type: () => [CategoryRoleplay] })
  categories: CategoryRoleplay[];
}
