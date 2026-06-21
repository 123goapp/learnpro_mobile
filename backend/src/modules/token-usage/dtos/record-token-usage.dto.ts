import {
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

/**
 * LENIENT by design — every writer POSTs best-effort. A missing optional field
 * must NOT 422 (which would drop the telemetry row). Only `feature` is
 * required; `kind` defaults to 'agent' and `requestCount` to 1 in the service.
 *
 * Contract: HANDOFF v3 PHẦN 2.1 ↔ writer payload keys (camelCase) PHẦN 3/4.
 * Keep the key names identical on both sides or the 2 sessions drift.
 */
export class RecordTokenUsageDto {
  @IsString()
  feature: string;

  @IsOptional()
  @IsString()
  kind?: string;

  @IsOptional()
  @IsString()
  userId?: string;

  @IsOptional()
  @IsInt()
  lessonId?: number;

  @IsOptional()
  @IsString()
  conversationId?: string;

  @IsOptional()
  @IsString()
  llmModel?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  llmPromptTokens?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  llmCompletionTokens?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  llmCachedTokens?: number;

  @IsOptional()
  @IsString()
  ttsModel?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  ttsCharacters?: number;

  @IsOptional()
  @IsString()
  sttModel?: string;

  @IsOptional()
  @IsNumber()
  sttAudioSeconds?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  requestCount?: number;

  @IsOptional()
  @IsDateString()
  sessionStartedAt?: string;
}
