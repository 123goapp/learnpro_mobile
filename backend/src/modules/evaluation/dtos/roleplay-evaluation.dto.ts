import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Min } from 'class-validator';
import { FIleWavEvaluationDto } from './file-wav-evalution.dto';

export class RoleplayEvaluationDto extends FIleWavEvaluationDto {
  @ApiProperty({ example: 'user_123' })
  @IsString()
  userId: string;

  @ApiProperty({ example: 1 })
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  lessonId: number;

  @ApiProperty({ example: 1, required: false })
  @Transform(({ value }) =>
    value === undefined || value === null || value === '' ? undefined : Number(value),
  )
  @IsOptional()
  @IsInt()
  @Min(1)
  progressId?: number;
}
