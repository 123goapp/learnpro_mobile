import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FolderItemType } from '../../../common/enums/folder-item-type.enum';
import {
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class AddFolderItemEntryDto {
  @ApiProperty({ description: 'Text to add (word or sentence)' })
  @ValidateIf((o) => !o.items || o.items.length === 0)
  @IsString()
  @MaxLength(2000)
  text?: string;

  @ApiPropertyOptional({ enum: FolderItemType })
  @IsOptional()
  @IsEnum(FolderItemType)
  type?: FolderItemType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  meaning?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  example?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  ipa?: string;
}

export class AddFolderItemDto {
  @ApiProperty({ description: 'Text to add (word or sentence)' })
  @IsString()
  @MaxLength(2000)
  text: string;

  @ApiPropertyOptional({ enum: FolderItemType, description: 'Optional type override' })
  @IsOptional()
  @IsEnum(FolderItemType)
  type?: FolderItemType;

  @ApiPropertyOptional({ type: [AddFolderItemEntryDto], description: 'Batch add items' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AddFolderItemEntryDto)
  items?: AddFolderItemEntryDto[];
}
