import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateSurveyDto {
  @ApiProperty({ example: ['Completed lesson 1'] })
  @IsArray()
  @IsString({ each: true })
  achievement: string[];

  @ApiProperty({ example: 'Steady improvement' })
  @IsString()
  @MaxLength(120)
  progress: string;

  @ApiProperty({ example: ['Pronunciation'] })
  @IsArray()
  @IsString({ each: true })
  challenges: string[];

  @ApiProperty({ example: ['Reading'] })
  @IsArray()
  @IsString({ each: true })
  hobbies: string[];

  @ApiProperty({ example: 'Yes' })
  @IsString()
  @MaxLength(50)
  practiceDaily: string;

  @ApiProperty({ example: '30 minutes' })
  @IsString()
  @MaxLength(50)
  timePractice: string;

  @ApiProperty({ example: 'b4b1c0a2-8f3d-4e2b-8d1b-8a9d2f2d1e11' })
  @IsUUID()
  userId: string;
}
