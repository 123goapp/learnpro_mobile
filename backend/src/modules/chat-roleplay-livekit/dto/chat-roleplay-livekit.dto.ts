import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsNumber, IsOptional, IsString } from 'class-validator';

export class CheckAndImproveDto {
  @ApiProperty({ example: 1 })
  @IsNumber()
  @Type(() => Number)
  lessonId: number;

  @ApiProperty({ example: 1 })
  @IsString()
  @Type(() => String)
  userId: string;

  @ApiProperty({ example: 'Hello! What is your name?' })
  @IsString()
  aiResponse: string;

  @ApiProperty({ example: 'My name are Linh' })
  @IsString()
  userResponse: string;
}

export class ImproveDto {
  @ApiProperty({ example: 1 })
  @IsNumber()
  @Type(() => Number)
  lessonId: number;

  @ApiProperty({ example: 1 })
  @IsString()
  @Type(() => String)
  userId: string;

  @ApiProperty({ example: 'Hello! What is your name?' })
  @IsString()
  aiResponse: string;

  @ApiProperty({ example: 'My name are Linh' })
  @IsString()
  userResponse: string;

  @ApiProperty({ example: 1 })
  @IsNumber()
  @Type(() => Number)
  progressId: number;
}

export class HintDto {
  @ApiProperty({ example: 1 })
  @IsString()
  @Type(() => String)
  userId: string;

  @ApiProperty({ example: 1 })
  @IsNumber()
  @Type(() => Number)
  lessonId: number;

  @ApiProperty({ example: 'Hello! What is your name?' })
  @IsString()
  aiResponse: string;
}

export class CheckTaskDto {
  @ApiProperty({ example: 1 })
  @IsNumber()
  @Type(() => Number)
  lessonId: number;

  @ApiProperty({ example: 'Hello, my name is Linh' })
  @IsString()
  userResponse: string;
}

export class CharacterReplyDto {
  @ApiProperty({ example: 1 })
  @IsNumber()
  @Type(() => Number)
  lessonId: number;

  @ApiProperty({ example: 'Hello, my name is Linh' })
  @IsString()
  userResponse: string;
}

export class VoiceDto {
  @ApiProperty({ example: 1 })
  @IsNumber()
  @Type(() => Number)
  lessonId: number;
}
export class SaveTaskDoneDto {
  @ApiProperty({ example: 1 })
  @IsNumber()
  lessonId: number;

  @ApiProperty({ example: 1 })
  @IsString()
  @Type(() => String)
  userId: string;

  @ApiProperty({ example: [1, 2, 3] })
  @IsArray()
  @IsNumber({}, { each: true })
  taskIds: number[];
}

export class SaveProgressLessonDto {
  @ApiProperty({ example: 1 })
  @IsNumber()
  lessonId: number;

  @ApiProperty({ example: 1 })
  @IsString()
  @Type(() => String)
  userId: string;

  @ApiProperty({ example: 1 })
  @IsNumber()
  taskId: number;

  @ApiProperty({ example: 'Good job!', required: false })
  @IsOptional()
  @IsString()
  aiResponse?: string;

  @ApiProperty({ example: 'Hello', required: false })
  @IsOptional()
  @IsString()
  userResponse?: string;

  @ApiProperty({ example: true, required: false })
  @IsOptional()
  @IsBoolean()
  isCorrect?: boolean;
}

export class GetHistoryDto {
  @ApiProperty({ example: 1, required: false })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  lessonId?: number;

  @ApiProperty({ example: 1 })
  @IsString()
  @Type(() => String)
  userId: string;

  @ApiProperty({ example: 10, required: false, default: 10 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  limit?: number = 10;

  @ApiProperty({ example: 1, required: false, default: 1 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  page?: number = 1;
}

export class GetProgressDto {
  @ApiProperty({ example: 1 })
  @IsString()
  @Type(() => String)
  userId: string;

  @ApiProperty({ example: 1 })
  @IsNumber()
  @Type(() => Number)
  lessonId: number;

  @ApiProperty({ example: 10, required: false, default: 10 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  limit?: number = 10;

  @ApiProperty({ example: 1, required: false, default: 1 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  page?: number = 1;
}

export class ResetProgressDTO {
  @ApiProperty({ example: 1 })
  @IsString()
  @Type(() => String)
  userId: string;

  @ApiProperty({ example: 1 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  lessonId?: number;
}
