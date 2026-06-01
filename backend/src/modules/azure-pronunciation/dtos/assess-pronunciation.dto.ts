import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { EvaluationModeEnum } from '@modules/evaluation/const/evaluation.const';

export class AssessPronunciationDto {
  @ApiProperty({ enum: EvaluationModeEnum })
  @IsEnum(EvaluationModeEnum)
  mode: EvaluationModeEnum;

  @ApiPropertyOptional({ example: 'Good morning.' })
  @IsOptional()
  @IsString()
  referenceText?: string;

  @ApiPropertyOptional({ example: 'en-US' })
  @IsOptional()
  @IsString()
  language?: string;
}
