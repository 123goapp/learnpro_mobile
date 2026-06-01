import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsNumber, IsOptional, IsString } from 'class-validator';

export class FilterDataDTO {
  @ApiPropertyOptional({
    description: 'UserID to get roleplay data',
    example: 1,
  })
  @IsOptional()
  @IsString()
  @Type(() => String)
  userId: string;
}

export class ResultLessonDto {
  @ApiProperty({ example: 1 })
  @IsString()
  @Type(() => String)
  userId: string;

  @ApiProperty({ example: 1 })
  @IsNumber()
  @Type(() => Number)
  roleplayId: number;
}
