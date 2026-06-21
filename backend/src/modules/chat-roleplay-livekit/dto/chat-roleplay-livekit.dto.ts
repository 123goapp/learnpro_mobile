import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsNumber, IsOptional, IsString, MaxLength } from 'class-validator';

export class CheckAndImproveDto {
  @ApiProperty({ example: 1 })
  @IsNumber()
  @Type(() => Number)
  lessonId: number;

  @ApiProperty({ example: 1 })
  @IsString()
  @Type(() => String)
  userId: string;

  @ApiProperty({ example: 'Hello! What is your name?' })
  @IsString()
  @MaxLength(4000) // P4: chống bơm prompt khổng lồ vào OpenAI (cost-amplification)
  aiResponse: string;

  @ApiProperty({ example: 'My name are Linh' })
  @IsString()
  @MaxLength(4000) // P4: chống bơm prompt khổng lồ vào OpenAI (cost-amplification)
  userResponse: string;
}

export class ImproveDto {
  @ApiProperty({ example: 1 })
  @IsNumber()
  @Type(() => Number)
  lessonId: number;

  @ApiProperty({ example: 1 })
  @IsString()
  @Type(() => String)
  userId: string;

  @ApiProperty({ example: 'Hello! What is your name?' })
  @IsString()
  @MaxLength(4000) // P4: chống bơm prompt khổng lồ vào OpenAI (cost-amplification)
  aiResponse: string;

  @ApiProperty({ example: 'My name are Linh' })
  @IsString()
  @MaxLength(4000) // P4: chống bơm prompt khổng lồ vào OpenAI (cost-amplification)
  userResponse: string;

  @ApiProperty({ example: 1 })
  @IsNumber()
  @Type(() => Number)
  progressId: number;
}

export class HintDto {
  @ApiProperty({ example: 1 })
  @IsString()
  @Type(() => String)
  userId: string;

  @ApiProperty({ example: 1 })
  @IsNumber()
  @Type(() => Number)
  lessonId: number;

  @ApiProperty({ example: 'Hello! What is your name?' })
  @IsString()
  @MaxLength(4000) // P4: chống bơm prompt khổng lồ vào OpenAI (cost-amplification)
  aiResponse: string;
}

export class CheckTaskDto {
  @ApiProperty({ example: 1 })
  @IsNumber()
  @Type(() => Number)
  lessonId: number;

  @ApiProperty({ example: 'Hello, my name is Linh' })
  @IsString()
  @MaxLength(4000) // P4: chống bơm prompt khổng lồ vào OpenAI (cost-amplification)
  userResponse: string;
}

export class CharacterReplyDto {
  @ApiProperty({ example: 1 })
  @IsNumber()
  @Type(() => Number)
  lessonId: number;

  @ApiProperty({ example: 'Hello, my name is Linh' })
  @IsString()
  @MaxLength(4000) // P4: chống bơm prompt khổng lồ vào OpenAI (cost-amplification)
  userResponse: string;
}

export class VoiceDto {
  @ApiProperty({ example: 1 })
  @IsNumber()
  @Type(() => Number)
  lessonId: number;
}
export class SaveTaskDoneDto {
  @ApiProperty({ example: 1 })
  @IsNumber()
  lessonId: number;

  @ApiProperty({ example: 1 })
  @IsString()
  @Type(() => String)
  userId: string;

  @ApiProperty({ example: [1, 2, 3] })
  @IsArray()
  @IsNumber({}, { each: true })
  taskIds: number[];
}

export class SaveProgressLessonDto {
  @ApiProperty({ example: 1 })
  @IsNumber()
  lessonId: number;

  @ApiProperty({ example: 1 })
  @IsString()
  @Type(() => String)
  userId: string;

  @ApiProperty({ example: 1 })
  @IsNumber()
  taskId: number;

  @ApiProperty({ example: 'Good job!', required: false })
  @IsOptional()
  @IsString()
  aiResponse?: string;

  @ApiProperty({ example: 'Hello', required: false })
  @IsOptional()
  @IsString()
  userResponse?: string;

  @ApiProperty({ example: true, required: false })
  @IsOptional()
  @IsBoolean()
  isCorrect?: boolean;
}

export class GetHistoryDto {
  @ApiProperty({ example: 1, required: false })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  lessonId?: number;

  @ApiProperty({ example: 1 })
  @IsString()
  @Type(() => String)
  userId: string;

  @ApiProperty({ example: 10, required: false, default: 10 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  limit?: number = 10;

  @ApiProperty({ example: 1, required: false, default: 1 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  page?: number = 1;
}

export class GetProgressDto {
  @ApiProperty({ example: 1 })
  @IsString()
  @Type(() => String)
  userId: string;

  @ApiProperty({ example: 1 })
  @IsNumber()
  @Type(() => Number)
  lessonId: number;

  // Bug 2026-06-19 (RolePlay resume mất tin nhắn): FE `.getRoleplayHistory` CHỈ gửi
  // userId+lessonId, KHÔNG gửi limit → getProgress `take(limit)` lấy `limit` lượt MỚI
  // NHẤT (ORDER BY createdAt DESC). default=10 → hội thoại >10 lượt MẤT lượt cũ khi vào
  // lại (FE chỉ load 1 trang, không paginate). Nâng default đủ phủ trọn 1 phiên RolePlay
  // (~5') kể cả resume nhiều lần. Endpoint /chat-roleplay-livekit/progress chỉ FE này gọi
  // → đổi default an toàn, FE-impact=0 (chỉ trả THÊM lượt cũ, shape không đổi).
  @ApiProperty({ example: 500, required: false, default: 500 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  limit?: number = 500;

  @ApiProperty({ example: 1, required: false, default: 1 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  page?: number = 1;
}

export class ResetProgressDTO {
  @ApiProperty({ example: 1 })
  @IsString()
  @Type(() => String)
  userId: string;

  @ApiProperty({ example: 1 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  lessonId?: number;
}
