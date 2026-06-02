import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { Gender } from '../../../common/enums/gender.enum';
import { Level } from '../../../common/enums/level.enum';

export class UpdateSurveyProfileDto {
  @ApiPropertyOptional({ example: ['Completed lesson 1'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  achievement?: string[];

  @ApiPropertyOptional({ example: 'Steady improvement' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  progress?: string;

  @ApiPropertyOptional({ example: ['Pronunciation'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  challenges?: string[];

  @ApiPropertyOptional({ example: ['Reading'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  hobbies?: string[];

  @ApiPropertyOptional({ example: 'Yes' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  practiceDaily?: string;

  @ApiPropertyOptional({ example: '30 minutes' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  timePractice?: string;

  @ApiPropertyOptional({ example: 'English' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  nativeLanguage?: string;

  @ApiPropertyOptional({ example: 'en' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  nativeLanguageCode?: string;

  @ApiPropertyOptional({ example: 'EN' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  countryCode: string;

  @ApiPropertyOptional({ example: '25' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  age?: string;

  @ApiPropertyOptional({ enum: Gender, example: Gender.UNSPECIFIED })
  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender;

  @ApiPropertyOptional({ example: 'John Doe' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ enum: Level, example: Level.A1 })
  @IsOptional()
  @IsEnum(Level)
  level?: Level;
}
