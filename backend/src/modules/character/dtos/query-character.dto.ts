import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { CharacterStatus } from '../../../common/enums/character-status.enum';
import { ResponseLanguage } from '../../../common/enums/response-language.enum';

export class QueryCharacterDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 'Luna' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ enum: CharacterStatus })
  @IsOptional()
  @IsEnum(CharacterStatus)
  status?: CharacterStatus;

  @ApiPropertyOptional({ example: 'US' })
  @IsOptional()
  @IsString()
  countryCode?: string;

  @ApiPropertyOptional({ enum: ResponseLanguage })
  @IsOptional()
  @IsEnum(ResponseLanguage)
  responseLanguage?: ResponseLanguage;

  @ApiPropertyOptional({ example: '544b30c4-be06-40f4-a416-8fcb498cc7da' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ example: 'GMT+7' })
  @IsOptional()
  @IsString()
  timeZone?: string;
}
