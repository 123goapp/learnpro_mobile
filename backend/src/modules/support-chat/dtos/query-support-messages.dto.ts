import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from 'src/common/dto/pagination-query.dto';

export class QuerySupportMessagesDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 'e56af293-b588-4790-b4d0-792dc53f7bc2' })
  @IsOptional()
  @IsUUID()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  userId?: string;
}
