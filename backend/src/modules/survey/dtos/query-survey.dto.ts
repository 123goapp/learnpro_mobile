import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class QuerySurveyDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 'Steady improvement' })
  @IsOptional()
  @IsString()
  progress?: string;

  @ApiPropertyOptional({ example: 'b4b1c0a2-8f3d-4e2b-8d1b-8a9d2f2d1e11' })
  @IsOptional()
  @IsUUID()
  userId?: string;
}
