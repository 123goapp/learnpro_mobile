import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateSessionDto {
  @ApiProperty({ example: 'b4b1c0a2-8f3d-4e2b-8d1b-8a9d2f2d1e11' })
  @IsUUID()
  userId: string;

  @ApiProperty({ example: 'a2c1d1b2-9f3d-4a2b-8d1b-8a9d2f2d1e22' })
  @IsUUID()
  deviceId: string;

  @ApiProperty({ example: 'hashed_refresh_token_123' })
  @IsString()
  @MaxLength(255)
  refreshTokenHash: string;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  isRevoked?: boolean;
}
