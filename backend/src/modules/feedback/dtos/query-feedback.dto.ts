import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { FeedbackType } from '../../../common/enums/feedback-type.enum';

export class QueryFeedbackDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 4 })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  rated?: number;

  @ApiPropertyOptional({ enum: FeedbackType })
  @IsOptional()
  @IsEnum(FeedbackType)
  type?: FeedbackType;

  @ApiPropertyOptional({ example: 'b4b1c0a2-8f3d-4e2b-8d1b-8a9d2f2d1e11' })
  @IsOptional()
  @IsUUID()
  userId?: string;
}
