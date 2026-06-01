import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { Gender } from '../../../common/enums/gender.enum';
import { Level } from '../../../common/enums/level.enum';

export class QueryProfileDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 'English' })
  @IsOptional()
  @IsString()
  nativeLanguage?: string;

  @ApiPropertyOptional({ enum: Gender })
  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender;

  @ApiPropertyOptional({ enum: Level })
  @IsOptional()
  @IsEnum(Level)
  level?: Level;

  @ApiPropertyOptional({ example: 'b4b1c0a2-8f3d-4e2b-8d1b-8a9d2f2d1e11' })
  @IsOptional()
  @IsUUID()
  userId?: string;
}
