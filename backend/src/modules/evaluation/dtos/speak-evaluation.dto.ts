import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Min } from 'class-validator';
import { FIleWavEvaluationDto } from './file-wav-evalution.dto';

export class SpeakEvaluationDto extends FIleWavEvaluationDto {
  @ApiProperty({ example: 'user_123' })
  @IsString()
  userId: string;

  @ApiProperty({ example: 1 })
  @Transform(({ value }) => Number(value))
  @IsOptional()
  lessonId?: number;

  @ApiPropertyOptional({ example: 10 })
  @Transform(({ value }) => (value === undefined ? value : Number(value)))
  @IsOptional()
  @IsInt()
  wordId?: number;

  @ApiPropertyOptional({ example: 'Hello' })
  @IsOptional()
  @IsString()
  referenceText?: string;
}

export class SpeakEvaluationFolderDto extends FIleWavEvaluationDto {
  @ApiProperty({ example: 'user_123' })
  @IsString()
  userId: string;

  @ApiProperty({ example: 'folder_123' })
  @IsString()
  folderId: string;

  @ApiProperty({ example: 'Good morning.' })
  @IsString()
  referenceText: string;

  @ApiPropertyOptional({ example: 10 })
  @Transform(({ value }) => (value === undefined ? value : Number(value)))
  @IsOptional()
  @IsInt()
  @Min(1)
  wordId?: number;
}
