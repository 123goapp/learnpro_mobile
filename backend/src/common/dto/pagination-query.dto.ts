import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import {
  PAGINATION_DEFAULT_LIMIT,
  PAGINATION_DEFAULT_PAGE,
  PAGINATION_DEFAULT_SORT_BY,
  PAGINATION_DEFAULT_SORT_ORDER,
  PAGINATION_MAX_LIMIT,
} from '../constants/pagination.constant';
import { SortOrder } from '../enums/sort-order.enum';

export class PaginationQueryDto {
  @ApiPropertyOptional({ example: PAGINATION_DEFAULT_PAGE })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  page?: number = PAGINATION_DEFAULT_PAGE;

  @ApiPropertyOptional({ example: PAGINATION_DEFAULT_LIMIT, maximum: PAGINATION_MAX_LIMIT })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(PAGINATION_MAX_LIMIT)
  limit?: number = PAGINATION_DEFAULT_LIMIT;

  @ApiPropertyOptional({ example: 'john' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ example: PAGINATION_DEFAULT_SORT_BY })
  @IsOptional()
  @IsString()
  sortBy?: string = PAGINATION_DEFAULT_SORT_BY;

  @ApiPropertyOptional({ example: PAGINATION_DEFAULT_SORT_ORDER, enum: SortOrder })
  @IsOptional()
  @IsEnum(SortOrder)
  sortOrder?: SortOrder = PAGINATION_DEFAULT_SORT_ORDER as SortOrder;
}
