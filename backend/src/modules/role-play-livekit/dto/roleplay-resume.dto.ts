import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsString } from 'class-validator';

export class RoleplayResumeQueryDto {
  @ApiProperty({ example: 'user-uuid' })
  @IsString()
  userId: string;

  @ApiProperty({ example: 1, description: 'Roleplay lesson id' })
  @IsInt()
  @Type(() => Number)
  lessonId: number;
}
