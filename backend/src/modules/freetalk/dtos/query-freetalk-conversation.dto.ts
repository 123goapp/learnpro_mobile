import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FreetalkHistoryType } from '../const/freetalk.const';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, Min } from 'class-validator';

export class QueryFreetalkConversationDto {
  @ApiProperty({ example: 'user_123' })
  @IsString()
  userId: string;

  @ApiPropertyOptional({ example: 20, description: 'Limit number of conversations' })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  limit?: number;

  @ApiPropertyOptional({ example: false, description: 'Fetch all conversations' })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  all?: boolean;

  @ApiPropertyOptional({ enum: FreetalkHistoryType, example: FreetalkHistoryType.FREETALK })
  @IsOptional()
  @IsEnum(FreetalkHistoryType)
  type?: FreetalkHistoryType;
}
