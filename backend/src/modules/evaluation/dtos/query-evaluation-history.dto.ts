import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { EvaluationTypeEnum } from '../const/evaluation.const';

export class QueryEvaluationHistoryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 'user_123' })
  @IsOptional()
  @IsString()
  userId?: string;

  @ApiPropertyOptional({ example: 1 })
  @Transform(({ value }) => (value === undefined ? value : Number(value)))
  @IsOptional()
  lessonId?: number;

  @ApiPropertyOptional({ enum: EvaluationTypeEnum })
  @IsOptional()
  @IsEnum(EvaluationTypeEnum)
  evaluationType?: EvaluationTypeEnum;
}
