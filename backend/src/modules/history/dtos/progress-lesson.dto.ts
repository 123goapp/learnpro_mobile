import { ApiProperty, OmitType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { LessonBlockEnum } from '../history.constant';

export class LearningQuestionHistoryDto {
  @ApiProperty({
    example: 1,
    description: 'ID của user cần cập nhật',
    type: Number,
    required: false,
  })
  @IsInt()
  @IsOptional()
  @Type(() => Number)
  id?: number;

  @ApiProperty({
    example: 'Yes, I understand the question.',
    description: 'Câu hỏi',
    required: false,
  })
  @IsOptional()
  @IsString()
  text?: string;

  @ApiProperty({
    example: true,
    description: 'Tin nhắn có phải do user gửi không?',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  isMine?: boolean;

  @ApiProperty({
    example: 'Yes, I understand the question.',
    description: 'Câu hỏi đã được dịch sang tiếng Việt',
    required: false,
  })
  @IsOptional()
  @IsString()
  translateQuestion?: string;

  @ApiProperty({
    example: 'Vâng, tôi hiểu câu hỏi.',
    description: 'Gợi ý cho câu hỏi, nếu có',
    required: false,
  })
  @IsOptional()
  @IsString()
  hint?: string;

  @ApiProperty({
    example: '5',
    description: 'Tốc độ đọc của người dùng (ví dụ: 5)',
    required: false,
  })
  @IsOptional()
  @IsString()
  speed?: string;

  @ApiProperty({
    example: false,
    description: 'Có báo cáo lỗi hay không',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  isReport?: boolean;

  @ApiProperty({
    example: 'standard',
    description: 'Loại giọng đọc (standard, natural, etc.)',
    required: false,
  })
  @IsString()
  @IsOptional()
  voiceType?: string;

  @ApiProperty({
    example: true,
    description: 'Trạng thái hoàn thành của câu hỏi',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  completed?: boolean;
}

export class CreateUserProgressLessonHistoryDto {
  @ApiProperty({
    example: 1,
    description: 'ID của user cần cập nhật',
    type: String,
  })
  @IsString()
  @Type(() => String)
  @IsNotEmpty()
  userId: string;

  // @ApiProperty({
  //   example: LessonBlockEnum.WARM_UP,
  //   description: 'Loại block của lesson (Warm-up, Practice, etc.)',
  //   enum: Object.values(LessonBlockEnum).filter(
  //     (value) => typeof value === 'number'
  //   ),
  //   required: true,
  // })
  // @Type(() => Number)
  // @IsEnum(LessonBlockEnum)
  // @IsNotEmpty()
  // blockType: LessonBlockEnum;

  // @ApiProperty({
  //   example: 1,
  //   description: 'Bước của lesson (1, 2, 3, ...)',
  //   type: Number,
  // })
  // @IsInt()
  // @Type(() => Number)
  // @IsNotEmpty()
  // step: number;

  @ApiProperty({
    example: 1,
    description: 'ID của lesson',
    type: Number,
  })
  @IsInt()
  @Type(() => Number)
  @IsNotEmpty()
  lessonId: number;

  // @ApiProperty({
  //   example: [
  //     {
  //       text: 'Yes, I understand the question.',
  //       userType: true,
  //       voiceType: 'standard',
  //       translateQuestion: 'Vâng, tôi hiểu câu hỏi.',
  //       hint: 'Vâng, tôi hiểu câu hỏi.',
  //       speed: '1',
  //       isReport: false,
  //       completed: true,
  //     },
  //   ],
  //   description: 'Danh sách câu hỏi đã hoàn thành trong sub-topic',
  //   type: [LearningQuestionHistoryDto],
  // })
  // @IsArray()
  // @ValidateNested({ each: true })
  // @Type(() => LearningQuestionHistoryDto)
  // questions: LearningQuestionHistoryDto[];
}

export class UpdateUserProgressLessonHistoryDto {
  @ApiProperty({
    example: 1,
    description: 'ID của user',
    type: String,
  })
  @IsUUID()
  @Type(() => String)
  @IsNotEmpty()
  userId: string;

  @ApiProperty({
    example: 1,
    description: 'ID của lesson',
    type: Number,
    required: false,
  })
  @IsInt()
  @Type(() => Number)
  @IsOptional()
  lessonId?: number;

  @ApiProperty({
    required: false,
    type: Boolean,
    example: false,
  })
  @Transform(({ value }) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  })
  @IsOptional()
  isAll?: boolean;
}

export class UpdateUserProgressHistoryDto extends OmitType(UpdateUserProgressLessonHistoryDto, [
  'isAll',
]) {
  @ApiProperty({
    example: LessonBlockEnum.WARM_UP,
    description: 'Loại block của lesson (Warm-up, Practice, etc.)',
    enum: Object.values(LessonBlockEnum).filter((value) => typeof value === 'number'),
    required: false,
  })
  @Type(() => Number)
  @IsEnum(LessonBlockEnum)
  @IsOptional()
  blockTypeCurrent?: LessonBlockEnum;

  @ApiProperty({
    example: 1,
    description: 'Bước của lesson (1, 2, 3, ...)',
    type: Number,
    required: false,
  })
  @IsInt()
  @Type(() => Number)
  @IsOptional()
  stepCurrent?: number;

  @ApiProperty({
    example: true,
    description: 'Trạng thái hoàn thành của lesson',
    required: false,
  })
  @IsBoolean()
  @IsOptional()
  completionStatus?: boolean;
}

export class UserProgressLessonHistoryQueryDto extends UpdateUserProgressLessonHistoryDto {
  @ApiProperty({
    description: 'Loại block của lesson (Warm-up, Practice, etc.)',
    enum: Object.values(LessonBlockEnum).filter((value) => typeof value === 'number'),
    required: false,
  })
  @Type(() => Number)
  @IsEnum(LessonBlockEnum)
  @IsOptional()
  // @IsNotEmpty()
  blockType?: LessonBlockEnum;

  @ApiProperty({
    description: 'Bước của lesson (1, 2, 3, ...)',
    type: Number,
    required: false,
  })
  @IsInt()
  @Type(() => Number)
  @IsOptional()
  step?: number;
}
