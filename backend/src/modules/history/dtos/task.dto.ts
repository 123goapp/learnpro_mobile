import { ApiProperty, PickType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsNumber, IsOptional, IsString } from 'class-validator';

export class CreateUserTaskHistoryDto {
  @ApiProperty({ example: 3, description: 'User Task History Id' })
  @IsNumber()
  @IsNotEmpty()
  userTaskHistoryId: number;

  @ApiProperty({
    example: 3,
    description: 'ID của lesson child',
    type: Number,
  })
  @IsNumber()
  @Type(() => Number)
  @IsOptional()
  lessonChildId?: number;

  @ApiProperty({
    example: 'user-uuid',
    description: 'ID của user',
    type: String,
  })
  @IsString()
  @Type(() => String)
  @IsNotEmpty()
  userId?: string;

  userLessonChildHistoryId?: number;

  // @ApiProperty({ example: 5 })
  // @IsNumber()
  // @IsNotEmpty()
  // taskId: number;

  completed?: boolean;
}

export class UpdateUserTaskHistoryDto extends PickType(CreateUserTaskHistoryDto, ['userId']) {
  @ApiProperty({ example: 1 })
  @IsNumber()
  @Type(() => Number)
  @IsNotEmpty()
  taskId: number;

  @ApiProperty({ example: true, required: true })
  @IsBoolean()
  @IsNotEmpty()
  completed?: boolean;
}
