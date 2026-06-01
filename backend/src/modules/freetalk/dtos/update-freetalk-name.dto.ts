import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';

export class UpdateFreetalkNameDto {
  @ApiProperty({ example: 'Travel Plans' })
  @IsString()
  @MaxLength(80)
  name: string;
}
