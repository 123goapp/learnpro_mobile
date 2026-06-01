import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsUUID, MaxLength } from 'class-validator';

export class AnalyzeWordDto {
  @ApiProperty({ description: 'User ID', example: 'user-uuid' })
  @IsUUID()
  userId: string;

  @ApiProperty({ description: 'English word to analyze' })
  @IsString()
  @MaxLength(64)
  text: string;
}
