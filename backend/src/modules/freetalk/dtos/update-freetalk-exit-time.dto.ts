import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class UpdateFreetalkExitTimeDto {
  @ApiProperty({ example: 'user_123' })
  @IsString()
  userId: string;
}
