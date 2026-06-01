import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsUUID, MaxLength } from 'class-validator';

export class AnalyzeSentenceDto {
  @ApiProperty({ description: 'User ID', example: 'user-uuid' })
  @IsUUID()
  userId: string;

  @ApiProperty({ description: 'English text to analyze' })
  @IsString()
  @MaxLength(2000)
  text: string;
}
