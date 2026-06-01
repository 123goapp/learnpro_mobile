import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Min } from 'class-validator';

export class QueryFreetalkMessageDto {
  @ApiPropertyOptional({ example: 'user-uuid', description: 'Id user' })
  @IsUUID()
  userId: string;

  @ApiPropertyOptional({ example: 0, description: 'Return messages after this sequence' })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(0)
  afterSequence?: number;

  @ApiPropertyOptional({ example: 100 })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  limit?: number;
}
