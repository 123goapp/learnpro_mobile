import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { FIleWavEvaluationDto } from './file-wav-evalution.dto';

export class DemoEvaluationDto extends FIleWavEvaluationDto {
  @ApiPropertyOptional({ example: 'user_123' })
  @IsOptional()
  @IsString()
  userId?: string;
}
