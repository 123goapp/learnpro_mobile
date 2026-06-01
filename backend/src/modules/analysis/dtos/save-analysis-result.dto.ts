import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AnalysisType } from '../../../common/enums/analysis-type.enum';
import { IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class SaveAnalysisResultDto {
  @ApiProperty({ description: 'User ID', example: 'user-uuid' })
  @IsUUID()
  userId: string;

  @ApiProperty({ enum: AnalysisType })
  @IsEnum(AnalysisType)
  analysisType: AnalysisType;

  @ApiProperty({ description: 'Original text' })
  @IsString()
  @MaxLength(2000)
  text: string;

  @ApiPropertyOptional({ description: 'Folder ID to save' })
  @IsOptional()
  @IsUUID()
  folderId?: string;
}
