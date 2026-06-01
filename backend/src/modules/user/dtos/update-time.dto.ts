import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNumber, Min } from 'class-validator';

export class UpdateTimeDto {
  @ApiProperty({ example: 100 })
  @Transform(({ value }) => Number(value))
  @IsNumber()
  @Min(0)
  time: number;
}
