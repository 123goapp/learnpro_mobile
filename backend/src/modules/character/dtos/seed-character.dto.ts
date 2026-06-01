import { ApiProperty } from '@nestjs/swagger';
import { Character } from '../entities/character.entity';

export class SeedCharacterItemDto {
  @ApiProperty({ type: () => Character })
  character: Partial<Character>;
}

export class ImportCharacterJsonDto {
  @ApiProperty({ type: () => [SeedCharacterItemDto] })
  items: SeedCharacterItemDto[];
}

export class ImportCharacterCsvDto {
  @ApiProperty({
    required: false,
    example: 'data/Copy of LearnPro_Voice_Tutor_V1.0 - Sheet1.csv',
    description: 'Relative path from project root',
  })
  filePath?: string;
}
