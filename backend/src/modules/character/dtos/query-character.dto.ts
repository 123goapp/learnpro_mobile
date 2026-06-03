import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { PAGINATION_MAX_LIMIT } from '../../../common/constants/pagination.constant';
import { CharacterStatus } from '../../../common/enums/character-status.enum';
import { ResponseLanguage } from '../../../common/enums/response-language.enum';

export class QueryCharacterDto extends PaginationQueryDto {
  // 2026-06-03: the Tutor (character) list is a small, fully-shown catalog on FE
  // (currently 20 entries). The global pagination default of 10 caused the FE to
  // surface only the first page (page 1 of 2). Override the default limit for
  // THIS endpoint only so a no-`limit` call returns the whole catalog; an
  // explicit `?limit=` from the client is still honored. Does not touch the
  // global PAGINATION_DEFAULT_LIMIT (other paginated endpoints unaffected).
  @ApiPropertyOptional({ example: PAGINATION_MAX_LIMIT, maximum: PAGINATION_MAX_LIMIT })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(PAGINATION_MAX_LIMIT)
  limit?: number = PAGINATION_MAX_LIMIT;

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
