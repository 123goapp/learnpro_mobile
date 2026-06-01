import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateSupportMessageDto {
  @ApiPropertyOptional({ example: 'eecb277d-465a-4a94-9419-21999ddddac1' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ example: 'Hi admin, I need help with payment.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  content?: string;
}
