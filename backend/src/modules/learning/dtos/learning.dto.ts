import { ApiProperty, PartialType } from '@nestjs/swagger';
import { IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID } from 'class-validator';
import { IImportLearningData } from '../interfaces/learning.interface';
import { Type } from 'class-transformer';

export class CreateLearningDto {
  @IsOptional()
  @IsNumber()
  id?: number;

  @ApiProperty({ description: 'Name of the learning', example: 'Everybody' })
  @IsNotEmpty()
  @IsString()
  name: string;
}

export class ImportLearningJSONDto {
  @ApiProperty({
    description: 'Input data of the aiArt',
    example: {
      inputUrl: 'https://example.com/image.jpg',
      prompt: 'A beautiful sunset over the mountains',
    },
    required: true,
  })
  @IsNotEmpty()
  inputData?: IImportLearningData;
}

export class LearningQueryDto {
  @ApiProperty({ example: 3, description: 'User Id', type: String })
  @IsUUID()
  @IsNotEmpty()
  userId: string;

  @ApiProperty({
    example: 3,
    description: 'Unit Id',
    type: Number,
    required: false,
  })
  @IsNumber()
  @Type(() => Number)
  @IsOptional()
  unitId?: number;

  @ApiProperty({
    example: 3,
    description: 'Level Id',
    type: Number,
    required: false,
  })
  @IsNumber()
  @Type(() => Number)
  @IsOptional()
  levelId?: number;
}

export class UpdateLearningDto extends PartialType(CreateLearningDto) {}
