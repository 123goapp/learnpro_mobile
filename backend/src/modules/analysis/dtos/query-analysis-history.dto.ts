import { ApiPropertyOptional } from '@nestjs/swagger';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { AnalysisType } from '../../../common/enums/analysis-type.enum';
import { IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';

export class QueryAnalysisHistoryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'User ID' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ enum: AnalysisType })
  @IsOptional()
  @IsEnum(AnalysisType)
  analysisType?: AnalysisType;

  @ApiPropertyOptional({ description: 'Exact original text' })
  @IsOptional()
  @IsString()
  originalText?: string;
}
