import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsString, IsUUID, MaxLength } from 'class-validator';
import { Gender } from '../../../common/enums/gender.enum';
import { Level } from '../../../common/enums/level.enum';

export class CreateProfileDto {
  @ApiProperty({ example: 'English' })
  @IsString()
  @MaxLength(50)
  nativeLanguage: string;

  @ApiProperty({ example: '25' })
  @IsString()
  @MaxLength(20)
  age: string;

  @ApiProperty({ enum: Gender, example: Gender.UNSPECIFIED })
  @IsEnum(Gender)
  gender: Gender;

  @ApiProperty({ example: 'John Doe' })
  @IsString()
  @MaxLength(120)
  name: string;

  @ApiProperty({ enum: Level, example: Level.A1 })
  @IsEnum(Level)
  level: Level;

  @ApiProperty({ example: 'b4b1c0a2-8f3d-4e2b-8d1b-8a9d2f2d1e11' })
  @IsUUID()
  userId: string;
}
