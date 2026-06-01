import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString } from 'class-validator';

export class GetSpeakProgressDto {
  @ApiProperty({ example: 'user-uuid' })
  @IsString()
  userId: string;

  @ApiProperty({ example: 1, description: 'Speak lesson id/order' })
  @IsInt()
  @Type(() => Number)
  lessonId: number;
}

export class SaveSpeakProgressDto {
  @ApiProperty({ example: 'user-uuid' })
  @IsString()
  userId: string;

  @ApiProperty({ example: 1, description: 'Speak lesson id/order' })
  @IsInt()
  @Type(() => Number)
  lessonId: number;

  @ApiProperty({ example: 101, description: 'Current word id being practiced' })
  @IsInt()
  @Type(() => Number)
  wordId: number;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/audio/voice-1.mp3' })
  @IsOptional()
  @IsString()
  voiceFileUrl?: string;

  @ApiPropertyOptional({ example: '/uploads/voice-1.mp3' })
  @IsOptional()
  @IsString()
  voiceFilePath?: string;
}

export class NextSpeakProgressDto {
  @ApiProperty({ example: 'user-uuid' })
  @IsString()
  userId: string;

  @ApiProperty({ example: 1, description: 'Speak lesson id/order' })
  @IsInt()
  @Type(() => Number)
  lessonId: number;

  @ApiProperty({ example: 101, description: 'Current word id to finalize' })
  @IsInt()
  @Type(() => Number)
  wordId: number;
}

export class SpeakProgressResponseDto {
  @ApiProperty({ example: 1 })
  lessonId: number;

  @ApiProperty({ example: 'user-uuid' })
  userId: string;

  @ApiPropertyOptional({ example: 101 })
  currentWordId?: number;

  @ApiPropertyOptional({ example: 101 })
  latestVoiceWordId?: number;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/audio/voice-1.mp3' })
  voiceFileUrl?: string;

  @ApiPropertyOptional({ example: '/uploads/voice-1.mp3' })
  voiceFilePath?: string;

  @ApiProperty({ example: [101, 102] })
  learnedWordIds: number[];

  @ApiPropertyOptional({ example: 50 })
  completionPercentage?: number;

  @ApiPropertyOptional({ example: false, nullable: true })
  completionStatus?: boolean;

  @ApiPropertyOptional({ example: '2026-04-11T00:00:00.000Z' })
  updatedAt?: Date;
}
