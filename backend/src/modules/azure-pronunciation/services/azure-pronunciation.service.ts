import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { createReadStream, promises as fsp } from 'fs';
import { ConfigService } from '@nestjs/config';
import {
  AZURE_PRONUNCIATION_DEFAULT_LANGUAGE,
  AZURE_PRONUNCIATION_REQUEST_TIMEOUT_MS,
} from '../const/azure-pronunciation.const';
import {
  AzurePronunciationAssessRequest,
  AzurePronunciationAssessResponse,
} from '../interfaces/azure-pronunciation.interface';
import { TokenUsageService } from '@modules/token-usage/services/token-usage.service';
@Injectable()
export class AzurePronunciationService {
  private readonly logger = new Logger(AzurePronunciationService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly tokenUsage: TokenUsageService,
  ) {}

  /**
   * Best-effort Azure-pron usage telemetry (HANDOFF v3 Nguồn #5). Azure Speech
   * bills per audio → record seconds (PCM16 mono = bytes/(sampleRate*2)) under
   * kind='azure'. Fire-and-forget, never throws.
   */
  private recordAzureUsage(audioSeconds: number): void {
    try {
      void this.tokenUsage.record({
        feature: 'speak_pron',
        kind: 'azure',
        sttModel: 'azure-pronunciation',
        sttAudioSeconds:
          Number.isFinite(audioSeconds) && audioSeconds > 0 ? audioSeconds : 0,
      });
    } catch {
      /* best-effort telemetry */
    }
  }

  async assess(
    request: AzurePronunciationAssessRequest,
  ): Promise<AzurePronunciationAssessResponse> {
    const key = this.configService.get<string>('AZURE_SPEECH_KEY');
    const region = this.configService.get<string>('AZURE_SPEECH_REGION');

    if (!key || !region) {
      throw new BadRequestException('Missing Azure Speech configuration');
    }

    if ((!request.audioBuffer || request.audioBuffer.length === 0) && !request.audioPath) {
      throw new BadRequestException('Audio buffer or path is required');
    }

    const language = AZURE_PRONUNCIATION_DEFAULT_LANGUAGE;
    const pronunciationParams: Record<string, unknown> = {
      GradingSystem: 'HundredMark',
      Granularity: 'Phoneme',
      Dimension: 'Comprehensive',
      EnableProsodyAssessment: 'True',
      PhonemeAlphabet: 'IPA',
      // NBestPhonemeCount: 5,
      // EnableMiscue: 'True',
    };

    if (request.mode === 'SCRIPTED' && request.referenceText) {
      pronunciationParams.ReferenceText = request.referenceText;
    }

    const pronunciationHeader = Buffer.from(JSON.stringify(pronunciationParams)).toString('base64');

    const url =
      `https://${region}.stt.speech.microsoft.com` +
      `/speech/recognition/conversation/cognitiveservices/v1` +
      `?language=${encodeURIComponent(language)}&format=detailed`;

    try {
      const t0 = Date.now();
      const audioBuffer = request.audioBuffer;
      const audioPath = request.audioPath;
      const audioData = audioBuffer ? new Uint8Array(audioBuffer) : createReadStream(audioPath);
      const audioHash = audioBuffer
        ? createHash('sha256').update(audioBuffer).digest('hex')
        : 'n/a';
      const audioBytes = audioBuffer ? audioBuffer.length : (await fsp.stat(audioPath)).size;

      const controller = new AbortController();
      const timeoutMs = AZURE_PRONUNCIATION_REQUEST_TIMEOUT_MS ?? 20000;
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      const sampleRate =
        request.sampleRate ??
        (audioBuffer ? this.getWavSampleRate(audioBuffer) : undefined) ??
        16000;

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': key,
          'Content-Type': `audio/wav; codecs=audio/pcm; samplerate=${sampleRate}`,
          'Pronunciation-Assessment': pronunciationHeader,
          Accept: 'application/json',
        },
        body: audioData,
        ...(audioBuffer ? {} : { duplex: 'half' as const }),
        signal: controller.signal,
      } as RequestInit);
      clearTimeout(timeoutId);

      const tHeaders = Date.now();
      this.logger.log(
        `[AzurePronunciation] ttfb_ms=${tHeaders - t0} mode=${request.mode} lang=${language} audio_bytes=${audioBytes} sampleRate=${sampleRate} sha256=${audioHash} resp_len=${response.headers.get('content-length') ?? 'n/a'}`,
      );

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`API Error ${response.status}: ${errText}`);
      }
      const data = await response.json();

      if (data.RecognitionStatus === 'InitialSilenceTimeout') {
        this.logger.warn(
          `[AzurePronunciation] initial-silence-timeout mode=${request.mode} audio_bytes=${audioBytes} sampleRate=${request.sampleRate ?? 'n/a'}`,
        );
      }

      if (data.Offset === 0 || data.Duration === 0) {
        this.logger.warn(
          `[AzurePronunciation] zero-offset-or-duration mode=${request.mode} audio_bytes=${audioBytes} sampleRate=${request.sampleRate ?? 'n/a'} offset=${data.Offset ?? 'n/a'} duration=${data.Duration ?? 'n/a'}`,
        );
      }

      const audioSeconds = sampleRate > 0 ? audioBytes / (sampleRate * 2) : 0;
      this.recordAzureUsage(audioSeconds);

      return { raw: data };
    } catch (error) {
      this.logger.error('Azure pronunciation assessment failed', error);
      throw new BadRequestException('Azure pronunciation assessment failed');
    }
  }

  private getWavSampleRate(buffer: Buffer): number | undefined {
    if (!buffer || buffer.length < 28) return undefined;
    try {
      return buffer.readUInt32LE(24);
    } catch {
      return undefined;
    }
  }
}
