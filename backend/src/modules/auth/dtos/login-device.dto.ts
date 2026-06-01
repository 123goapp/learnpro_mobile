import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { DeviceCategory } from '../../../common/enums/device-category.enum';

export class LoginDeviceDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  @IsString()
  @MaxLength(255)
  deviceId: string;

  @ApiProperty({ enum: DeviceCategory, example: DeviceCategory.MOBILE })
  @IsEnum(DeviceCategory)
  deviceCategory: DeviceCategory;

  @ApiPropertyOptional({ example: 'GMT+7' })
  @IsOptional()
  @IsString()
  timeZone?: string;

  @ApiPropertyOptional({ example: 'fcm_push_token' })
  @IsOptional()
  @IsString()
  pushToken?: string;

  @ApiPropertyOptional({ example: { os: 'iOS', version: '17.0' } })
  @IsOptional()
  @IsObject()
  @Transform(({ value }) => value)
  deviceInfo?: Record<string, unknown>;
}
