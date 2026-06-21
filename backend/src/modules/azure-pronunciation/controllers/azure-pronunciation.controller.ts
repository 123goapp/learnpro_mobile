import {
  BadRequestException,
  Body,
  Controller,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiBody,
} from '@nestjs/swagger';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { ApiResponseDto } from 'src/common/dto/api-response.dto';
import { AssessPronunciationDto } from '../dtos/assess-pronunciation.dto';
import { AzurePronunciationService } from '../services/azure-pronunciation.service';
import * as fs from 'fs';
import * as path from 'path';

const TEMP_AUDIO_DIR = './temp_audio';
const tempAudioStorage = diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(TEMP_AUDIO_DIR, { recursive: true });
    cb(null, TEMP_AUDIO_DIR);
  },
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${unique}${path.extname(file.originalname)}`);
  },
});

@ApiTags('azure-pronunciation')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('azure-pronunciation')
export class AzurePronunciationController {
  constructor(private readonly azureService: AzurePronunciationService) {}

  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        mode: { type: 'string', enum: ['SCRIPTED', 'UNSCRIPTED'] },
        referenceText: { type: 'string' },
        language: { type: 'string' },
      },
      required: ['file', 'mode'],
    },
  })
  @Post('assess')
  @ApiOperation({ summary: 'Assess pronunciation using Azure (raw result)' })
  @ApiConsumes('multipart/form-data')
  @ApiResponse({ status: 200, type: ApiResponseDto })
  @UseInterceptors(FileInterceptor('file', { storage: tempAudioStorage, limits: { fileSize: 15 * 1024 * 1024 } })) // P4: giới hạn 15MB audio
  async assess(@UploadedFile() file: Express.Multer.File, @Body() body: AssessPronunciationDto) {
    if (!file) {
      throw new BadRequestException('Audio file is required');
    }

    try {
      const result = await this.azureService.assess({
        audioPath: file.path,
        mode: body.mode,
        referenceText: body.referenceText,
      });

      return {
        success: true,
        message: 'Azure pronunciation assessed successfully',
        data: result,
      };
    } finally {
      if (file.path) {
        fs.unlink(file.path, () => undefined);
      }
    }
  }
}
