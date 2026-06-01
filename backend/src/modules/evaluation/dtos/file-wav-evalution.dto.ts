import { ApiProperty } from '@nestjs/swagger';
import { Express } from 'express';

export class FIleWavEvaluationDto {
  @ApiProperty({
    type: 'string',
    format: 'binary',
    description: 'Input WAV file',
    example: 'file.wav',
  })
  pathVoice: Express.Multer.File;
}
