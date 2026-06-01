import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FreetalkHistoryType } from '../const/freetalk.const';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateFreetalkConversationDto {
  @ApiProperty({ example: 'user_123' })
  @IsString()
  userId: string;

  @ApiPropertyOptional({ example: 'Daily Practice' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ example: 'Asia/Bangkok' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  timezone?: string;

  @ApiPropertyOptional({ enum: FreetalkHistoryType, example: FreetalkHistoryType.FREETALK })
  @IsOptional()
  @IsEnum(FreetalkHistoryType)
  type?: FreetalkHistoryType;
}
