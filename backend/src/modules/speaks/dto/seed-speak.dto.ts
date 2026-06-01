import { ApiProperty } from '@nestjs/swagger';
import { Speak } from '../entities/speak.entity';

export class SeedSpeakItemDto {
  @ApiProperty({ type: () => Speak })
  speak: Speak;
}

export class ImportSpeakJsonDto {
  @ApiProperty({ type: () => [SeedSpeakItemDto] })
  items: SeedSpeakItemDto[];
}

export class ImportSpeakCsvDto {
  @ApiProperty({
    required: false,
    example: 'data/DataSpeak_LearnPro.csv',
    description: 'Relative path from project root',
  })
  filePath?: string;
}
