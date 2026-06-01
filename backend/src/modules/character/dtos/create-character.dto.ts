import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsArray, IsEnum, IsNumber, IsString, MaxLength, Min } from 'class-validator';
import { CharacterSpeed } from '../../../common/enums/character-speed.enum';
import { CharacterStatus } from '../../../common/enums/character-status.enum';
import { FeedbackStyle } from '../../../common/enums/feedback-style.enum';
import { ResponseLanguage } from '../../../common/enums/response-language.enum';
import { ResponseLength } from '../../../common/enums/response-length.enum';
import { ResponseMode } from '../../../common/enums/response-mode.enum';

export class CreateCharacterDto {
  @ApiProperty({ example: 'Luna' })
  @IsString()
  @MaxLength(120)
  name: string;

  @ApiProperty({ example: ['friendly', 'curious'] })
  @IsArray()
  @IsString({ each: true })
  personality: string[];

  @ApiProperty({ enum: CharacterSpeed, example: CharacterSpeed.NORMAL })
  @IsEnum(CharacterSpeed)
  speed: CharacterSpeed;

  @ApiProperty({ example: 'https://cdn.example.com/avatar.png' })
  @IsString()
  @MaxLength(500)
  avatar: string;

  @ApiProperty({ example: 'US' })
  @IsString()
  @MaxLength(10)
  countryCode: string;

  @ApiProperty({ enum: CharacterStatus, example: CharacterStatus.ACTIVE })
  @IsEnum(CharacterStatus)
  status: CharacterStatus;

  @ApiProperty({ example: 19.99 })
  @Transform(({ value }) => Number(value))
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  price: number;

  @ApiProperty({ example: 'Hello there!' })
  @IsString()
  greetingMessage: string;

  @ApiProperty({ example: 'audio://greeting.mp3' })
  @IsString()
  voiceGreeting: string;

  @ApiProperty({ example: 'https://cdn.example.com/intro.mp4' })
  @IsString()
  @MaxLength(500)
  videoUrl: string;

  @ApiProperty({ example: 'audio://intro.mp3' })
  @IsString()
  voiceIntro: string;

  @ApiProperty({ example: 'I am your learning companion.' })
  @IsString()
  introMessage: string;

  @ApiProperty({ enum: ResponseLanguage, example: ResponseLanguage.EN })
  @IsEnum(ResponseLanguage)
  responseLanguage: ResponseLanguage;

  @ApiProperty({ enum: ResponseMode, example: ResponseMode.TEXT })
  @IsEnum(ResponseMode)
  responseMode: ResponseMode;

  @ApiProperty({ enum: FeedbackStyle, example: FeedbackStyle.SOFT })
  @IsEnum(FeedbackStyle)
  feedbackStyle: FeedbackStyle;

  @ApiProperty({ enum: ResponseLength, example: ResponseLength.MEDIUM })
  @IsEnum(ResponseLength)
  responseLength: ResponseLength;
}
