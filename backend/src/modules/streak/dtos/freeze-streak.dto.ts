import { ApiProperty } from '@nestjs/swagger';
import { IsDateString } from 'class-validator';

export class FreezeStreakDto {
  @ApiProperty({
    example: '2026-05-18',
    description: 'Date to restore in streak (YYYY-MM-DD)',
  })
  @IsDateString({ strict: true })
  targetDate: string;
}
