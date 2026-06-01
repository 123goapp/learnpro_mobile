import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, Min } from 'class-validator';

class SpeakContentDto {
  @ApiProperty({ example: 'en' })
  language: string;

  @ApiProperty({ example: 'Hello' })
  content: string;

  @ApiPropertyOptional({ example: 'en_1_1.mp3' })
  voice_link?: string | null;

  @ApiPropertyOptional({ type: [Object], description: 'Evaluation histories for this word/item' })
  evaluationHistories?: Record<string, unknown>[];
}

class StepDto {
  @ApiProperty({ example: 1 })
  order: number;

  @ApiProperty({ type: [SpeakContentDto] })
  speakContents: SpeakContentDto[];
}

class SpeakProgressDto {
  @ApiPropertyOptional({ example: false })
  completionStatus?: boolean | null;

  @ApiProperty({ example: 7 })
  completion: number;

  @ApiProperty({ example: 35 })
  completionPercentage: number;
}

class SpeakLessonDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Daily Vocabulary 1' })
  name: string;

  @ApiProperty({ example: 20 })
  totalWords: number;

  @ApiProperty({ example: 5 })
  totalSentences: number;

  @ApiProperty({ type: SpeakProgressDto })
  progress: SpeakProgressDto;
}

class SpeakWorkedWordDto {
  @ApiProperty({ example: 101 })
  wordId: number;

  @ApiPropertyOptional({ example: 'apple' })
  text?: string | null;

  @ApiProperty({ example: true })
  completionStatus: boolean;
}

class SpeakSummaryDto {
  @ApiProperty({ example: 10 })
  totalWordsDone: number;

  @ApiProperty({ example: 7 })
  totalWordsCompleted: number;

  @ApiProperty({ example: 3 })
  totalWordsRemaining: number;
}

export class SpeakListResponseDto {
  @ApiProperty({ example: 'Goals' })
  category: string;

  @ApiProperty({ isArray: true, example: ['Career & Work', 'My Vocab'] })
  goals: string[];

  @ApiProperty({ type: SpeakSummaryDto })
  summary: SpeakSummaryDto;

  @ApiProperty({ type: [SpeakWorkedWordDto] })
  workedWords: SpeakWorkedWordDto[];

  @ApiProperty({ type: [SpeakLessonDto] })
  speaks: SpeakLessonDto[];
}

export class SpeakDetailResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Daily Vocabulary 1' })
  name: string;

  @ApiProperty({ type: [StepDto] })
  steps: StepDto[];
}

export class SpeakQueryDTO {
  @ApiProperty({ example: 'user-uuid', description: 'User Id', type: String })
  @IsString()
  @Type(() => String)
  @IsNotEmpty()
  userId: string;
}

export class SpeakDetailQueryDto {
  @ApiProperty({ example: 'user-uuid', description: 'User Id', type: String })
  @IsString()
  @Type(() => String)
  @IsNotEmpty()
  userId: string;

  @ApiProperty({ example: 1, description: 'Speak lesson id/order' })
  @IsInt()
  @Min(1)
  @Type(() => Number)
  lessonId: number;
}
