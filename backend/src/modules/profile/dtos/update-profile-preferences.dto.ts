import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { FeedbackStyle } from '../../../common/enums/feedback-style.enum';
import { ResponseLength } from '../../../common/enums/response-length.enum';

export class UpdateProfilePreferencesDto {
  @ApiPropertyOptional({ example: 'English' })
  @IsOptional()
  @IsString()
  nativeLanguage?: string;

  @ApiPropertyOptional({ enum: ResponseLength })
  @IsOptional()
  @IsEnum(ResponseLength)
  responseLength?: ResponseLength;

  @ApiPropertyOptional({ enum: FeedbackStyle })
  @IsOptional()
  @IsEnum(FeedbackStyle)
  feedbackStyle?: FeedbackStyle;
}
