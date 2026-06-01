import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TypeReportRoleplayENUM } from '../enum/roleplay.enum';
import { IsBoolean, IsDateString, IsEnum, IsNumber, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import { Optional } from '@nestjs/common';

export class ReportRoleplayDTO {
  @ApiProperty({
    example: 'user-uuid',
    description: "User's ID Report",
    type: String,
  })
  @IsString()
  @Type(() => String)
  userId: string;

  @ApiProperty({
    example: 1,
    description: 'ID của roleplay',
  })
  @IsNumber()
  @Type(() => Number)
  roleplayId: number;

  @ApiProperty({
    example: 10,
    description: 'ID của task roleplay',
    required: false,
  })
  @IsNumber()
  @Optional()
  taskId: number;

  @ApiPropertyOptional({
    example: 'Audio bị rè khi AI nói',
    description: 'Nội dung report chi tiết',
  })
  @IsString()
  @IsOptional()
  content?: string;

  @ApiPropertyOptional({
    example: false,
    description: 'User đã hoàn thành lesson hay chưa',
  })
  isLessonDone: boolean;

  @ApiPropertyOptional({
    example: false,
    description: 'Báo cáo cả lesson hay chỉ message gặp sự cố',
    required: false,
  })
  @IsBoolean()
  @IsOptional()
  isWholeLesson: boolean;

  @ApiProperty({
    enum: TypeReportRoleplayENUM,
    example: TypeReportRoleplayENUM.AUDIO_PROBLEM,
    description: 'Loại report',
  })
  typeReport: TypeReportRoleplayENUM;
}

export class FilterReportRoleplayDTO {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Type(() => String)
  userId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  appVersion?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  country?: string;

  @ApiPropertyOptional({
    example: 'IOS | Android',
  })
  @IsOptional()
  @IsString()
  deviceType?: string;

  @ApiPropertyOptional({
    example: '2026-03-01',
  })
  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @ApiPropertyOptional({
    example: '2026-03-10',
  })
  @IsOptional()
  @IsDateString()
  toDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  isLessonDone?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEnum(TypeReportRoleplayENUM)
  typeReport?: TypeReportRoleplayENUM;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  roleplayId?: number;
}
