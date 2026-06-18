import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

// Trạng thái suy ra từ chuỗi message + adminLastSeenAt + adminClosedAt:
//   closed       = adminClosedAt >= lastMessageAt (admin chủ động đóng,
//                  vd user chỉ "Cảm ơn anh" — user gửi msg MỚI sau đó tự re-open)
//   answered     = lastSenderType=ADMIN
//   new          = lastSenderType=USER + KHÔNG có admin message nào trong conv
//   in_progress  = lastSenderType=USER + admin ĐÃ ĐỌC msg cuối (adminLastSeenAt >= lastMessageAt)
//   reopened     = lastSenderType=USER + đã có admin message trước + admin CHƯA ĐỌC msg cuối
//   empty        = 0 message (ẩn mặc định)
export enum SupportConversationStatus {
  ALL = 'all',
  NEW = 'new',
  IN_PROGRESS = 'in_progress',
  REOPENED = 'reopened',
  ANSWERED = 'answered',
  CLOSED = 'closed',
}

export enum SupportUserType {
  ALL = 'all',
  FREE = 'free',
  TRIAL = 'trial',
  PREM = 'prem',
}

export class QueryAdminConversationsDto {
  @ApiPropertyOptional({ enum: SupportConversationStatus, default: SupportConversationStatus.ALL })
  @IsOptional()
  @IsEnum(SupportConversationStatus)
  status?: SupportConversationStatus;

  @ApiPropertyOptional({ enum: SupportUserType, default: SupportUserType.ALL })
  @IsOptional()
  @IsEnum(SupportUserType)
  userType?: SupportUserType;

  // username (profiles.name) HOẶC userId — chuỗi tự do, tìm kiếm bằng ILIKE prefix-aware.
  @ApiPropertyOptional({ example: 'BlueFox' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  q?: string;

  // Lọc theo conversation.createdAt (chốt #5). Định dạng YYYY-MM-DD; backend ép về [00:00, 23:59].
  @ApiPropertyOptional({ example: '2026-06-01' })
  @IsOptional()
  @IsString()
  dateFrom?: string;

  @ApiPropertyOptional({ example: '2026-06-17' })
  @IsOptional()
  @IsString()
  dateTo?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 30, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
