import { ApiProperty, PickType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { RolePlayBlockEnum } from '../history.constant';

export class LessonChildQuestionHistoryDto {
  @IsOptional()
  id: number;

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
    example: '1',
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
    description: 'Trạng thái hoàn thành của task',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  completed?: boolean;
}

export class CreateUserLessonChildQuestionHistoryDto {
  @ApiProperty({
    example: 1,
    description: 'ID của user cần cập nhật',
    type: String,
  })
  @IsUUID()
  @Type(() => String)
  @IsNotEmpty()
  userId: string;

  @ApiProperty({
    example: 1,
    description: 'ID của lesson child cần cập nhật',
    type: Number,
  })
  @IsInt()
  @Type(() => Number)
  @IsNotEmpty()
  lessonChildId: number;

  @ApiProperty({
    example: 1,
    description: 'ID của task cần cập nhật',
    type: Number,
  })
  @IsOptional()
  @IsInt()
  @Type(() => Number)
  taskId?: number;

  @ApiProperty({
    example: RolePlayBlockEnum.WARM_UP,
    description: 'Loại block của lesson (Warm-up, Practice, etc.)',
    enum: Object.values(RolePlayBlockEnum).filter((value) => typeof value === 'number'),
    required: true,
  })
  @Type(() => Number)
  @IsEnum(RolePlayBlockEnum)
  @IsNotEmpty()
  blockType: RolePlayBlockEnum;

  @ApiProperty({
    example: [
      {
        text: 'Do you understand the question?',
        isMine: true,
        voiceType: 'standard',
        translateQuestion: 'Vâng, tôi hiểu câu hỏi.',
        hint: 'Hãy trả lời câu hỏi một cách tự tin.',
        speed: '1',
        isReport: false,
        completed: true,
      },
    ],
    description: 'Danh sách các câu hỏi của task',
    type: [LessonChildQuestionHistoryDto],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LessonChildQuestionHistoryDto)
  questions: LessonChildQuestionHistoryDto[];
}

export class UpdateUserLessonChildQuestionHistoryDto extends PickType(
  CreateUserLessonChildQuestionHistoryDto,
  ['userId', 'lessonChildId'],
) {
  @ApiProperty({
    example: RolePlayBlockEnum.WARM_UP,
    description: 'Loại block của lesson (Warm-up, Practice, etc.)',
    enum: Object.values(RolePlayBlockEnum).filter((value) => typeof value === 'number'),
    required: false,
  })
  @Type(() => Number)
  @IsEnum(RolePlayBlockEnum)
  @IsOptional()
  blockTypeCurrent?: RolePlayBlockEnum;

  @ApiProperty({ example: true, required: false })
  @IsBoolean()
  @IsOptional()
  completed?: boolean;
}
