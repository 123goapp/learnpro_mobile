import { ApiProperty, PartialType } from '@nestjs/swagger';
import { IsNotEmpty, IsNumber, IsOptional, IsString } from 'class-validator';

export class CreateLearningLessonDto {
  @IsOptional()
  @IsNumber()
  id?: number;

  @ApiProperty({
    description: 'Name of the learningLesson',
    example: 'Everybody',
  })
  @IsNotEmpty()
  @IsString()
  name: string;
}

export class ImportLearningLessonJSONDto {
  @ApiProperty({
    description: 'Input data of the aiArt',
    example: {
      inputUrl: 'https://example.com/image.jpg',
      prompt: 'A beautiful sunset over the mountains',
    },
    required: true,
  })
  @IsNotEmpty()
  // inputData?: IImportLessonData;
  inputData?: object;
}

export class UpdateLearningLessonDto extends PartialType(CreateLearningLessonDto) {}
