import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty } from 'class-validator';

export class LessonDetailQueryDto {
  @ApiProperty({ example: 1, description: 'Lesson bundle id' })
  @Type(() => Number)
  @IsInt()
  @IsNotEmpty()
  lessonBundleId: number;
}

export class LessonResultQueryDto {
  @ApiProperty({ example: 1, description: 'Lesson bundle id' })
  @Type(() => Number)
  @IsInt()
  @IsNotEmpty()
  lessonBundleId: number;
}
