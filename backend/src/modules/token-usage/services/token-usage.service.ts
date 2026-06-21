import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { RecordTokenUsageDto } from '../dtos/record-token-usage.dto';
import { AiTokenUsage } from '../entities/ai-token-usage.entity';

/**
 * Persists ONE token-usage row. SHARED by both entry paths (HANDOFF v3):
 *   - HTTP: `InternalTokenUsageController` (agents + translate/speech services)
 *   - in-process: other backend modules inject this service directly for the
 *     backend's own LLM (#4) / Azure-pron (#5) calls — NO self-HTTP.
 *
 * BEST-EFFORT: any DB error is swallowed + logged (never thrown) so a telemetry
 * write can never break the caller (a learner's request / an agent shutdown).
 * Defaults: `kind='agent'`, `requestCount=1`. Column mapping is done by the
 * entity (camelCase props → snake_case columns) — do NOT hand-write snake_case.
 */
@Injectable()
export class TokenUsageService {
  private readonly logger = new Logger(TokenUsageService.name);

  constructor(
    @InjectRepository(AiTokenUsage)
    private readonly repo: Repository<AiTokenUsage>,
  ) {}

  async record(dto: RecordTokenUsageDto): Promise<void> {
    try {
      await this.repo.insert({
        feature: dto.feature,
        kind: dto.kind ?? 'agent',
        userId: dto.userId ?? null,
        lessonId: dto.lessonId ?? null,
        conversationId: dto.conversationId ?? null,
        llmModel: dto.llmModel ?? null,
        llmPromptTokens: dto.llmPromptTokens ?? 0,
        llmCompletionTokens: dto.llmCompletionTokens ?? 0,
        llmCachedTokens: dto.llmCachedTokens ?? 0,
        ttsModel: dto.ttsModel ?? null,
        ttsCharacters: dto.ttsCharacters ?? 0,
        sttModel: dto.sttModel ?? null,
        sttAudioSeconds: dto.sttAudioSeconds ?? 0,
        requestCount: dto.requestCount ?? 1,
        sessionStartedAt: dto.sessionStartedAt
          ? new Date(dto.sessionStartedAt)
          : null,
      });
    } catch (e) {
      this.logger.warn(
        `[token-usage] insert failed (ignored): ${(e as Error)?.message}`,
      );
    }
  }
}
