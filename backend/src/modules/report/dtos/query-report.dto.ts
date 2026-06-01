import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { ReportType } from '../../../common/enums/report-type.enum';

export class QueryReportDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 3 })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  rate?: number;

  @ApiPropertyOptional({ enum: ReportType })
  @IsOptional()
  @IsEnum(ReportType)
  type?: ReportType;

  @ApiPropertyOptional({ example: 'b4b1c0a2-8f3d-4e2b-8d1b-8a9d2f2d1e11' })
  @IsOptional()
  @IsUUID()
  userId?: string;
}
