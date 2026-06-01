import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { LearningStepTypeEnum } from '../const/evaluation.const';

export class LearningEvaluationDto {
  @ApiProperty({ example: 'user_123' })
  @IsString()
  userId: string;

  @ApiProperty({ example: 1 })
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  lessonId: number;

  @ApiProperty({ enum: LearningStepTypeEnum })
  @IsOptional()
  @IsEnum(LearningStepTypeEnum)
  stepType?: LearningStepTypeEnum;

  @ApiProperty({ example: 1 })
  @Transform(({ value }) => Number(value))
  @IsInt()
  progressId: number;
}
