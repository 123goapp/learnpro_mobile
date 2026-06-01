import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { FreetalkUserType } from '../const/freetalk.const';

export class CreateFreetalkMessageDto {
  @ApiProperty({ enum: FreetalkUserType, example: FreetalkUserType.USER })
  @IsEnum(FreetalkUserType)
  userType: FreetalkUserType;

  @ApiProperty({ example: 'Hello, how are you?' })
  @IsString()
  @MaxLength(4000)
  text: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  sequence?: number;
}
