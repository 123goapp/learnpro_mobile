import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { FeedbackStyle } from '../../../common/enums/feedback-style.enum';
import { ResponseLength } from '../../../common/enums/response-length.enum';

export class UpdateProfilePreferencesDto {
  @ApiPropertyOptional({ example: 'English' })
  @IsOptional()
  @IsString()
  nativeLanguage?: string;

  // Tutor SPEAKING/TEACHING language ("Ngôn ngữ của gia sư"). Free-form
  // language string (the FE picker offers ~50 languages, e.g.
  // "Vietnamese (Tiếng Việt)"). Distinct from `nativeLanguage` (translation
  // language). Optional + additive: when absent the tutor language defaults
  // to `nativeLanguage`.
  @ApiPropertyOptional({ example: 'Vietnamese (Tiếng Việt)' })
  @IsOptional()
  @IsString()
  responseLanguage?: string;

  @ApiPropertyOptional({ enum: ResponseLength })
  @IsOptional()
  @IsEnum(ResponseLength)
  responseLength?: ResponseLength;

  @ApiPropertyOptional({ enum: FeedbackStyle })
  @IsOptional()
  @IsEnum(FeedbackStyle)
  feedbackStyle?: FeedbackStyle;
}
