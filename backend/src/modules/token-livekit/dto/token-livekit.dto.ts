import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsNumber, IsOptional, IsString } from 'class-validator';

export class LivekitDTO {
  @ApiProperty({ example: 'user-uuid', description: 'User ID for token livekit', type: String })
  @IsString()
  @Type(() => String)
  userId: string;

  @ApiProperty({ example: 1, description: 'Lesson ID for learn path token livekit' })
  @IsNumber()
  @IsOptional()
  lessonId: number;
}

export class TokenLivekitTranslate extends LivekitDTO {
  @ApiProperty({ example: 'en', description: 'Language code for translation', type: String })
  @IsString()
  @Type(() => String)
  sourceLanguage: string;

  @ApiProperty({ example: 'en', description: 'Language code for translation', type: String })
  @IsString()
  @Type(() => String)
  targetLanguage: string;
}
