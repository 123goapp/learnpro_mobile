import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString } from 'class-validator';
import { RolePlayBlockEnum } from '../history.constant';

export class CreateUserLessonChildHistoryDto {
  @ApiProperty({ example: 2, description: 'User Id', type: String })
  @IsString()
  @Type(() => String)
  @IsNotEmpty()
  userId: string;

  @ApiProperty({
    example: 1,
    description: 'ID of the lesson child',
    type: Number,
  })
  @Type(() => Number)
  @IsNumber()
  @IsNotEmpty()
  lessonChildId: number;

  completed?: boolean;
}

export class UpdateUserLessonChildHistoryDto {
  @ApiProperty({ example: true, description: 'Completion status' })
  @IsBoolean()
  @IsNotEmpty()
  completed: boolean;
}

export class UserLessonChildHistoryQueryDto extends CreateUserLessonChildHistoryDto {}

export class LessonChildQuestionHistoryQueryDto extends CreateUserLessonChildHistoryDto {
  @ApiProperty({
    example: 1,
    description: 'ID of the lesson child',
    type: Number,
    required: false,
  })
  @Type(() => Number)
  @IsNumber()
  @IsOptional()
  taskId: number;

  @ApiProperty({
    example: RolePlayBlockEnum.WARM_UP,
    description: 'Loại block của lesson (Warm-up, Practice, etc.)',
    enum: Object.values(RolePlayBlockEnum).filter((value) => typeof value === 'number'),
    required: false,
  })
  @Type(() => Number)
  @IsEnum(RolePlayBlockEnum)
  @IsOptional()
  blockType?: RolePlayBlockEnum;
}

export class DeleteUserLessonHistoryDto extends CreateUserLessonChildHistoryDto {}
