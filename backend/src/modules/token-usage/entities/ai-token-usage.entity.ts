import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * One row of AI token/usage telemetry. Rows are INTENTIONALLY non-uniform
 * (HANDOFF v3 — 6 sources): an agent session writes 1 aggregate row spanning
 * llm+tts+stt (`kind='agent'`); translate/speech/backend/azure write 1 row per
 * request/batch filling only their dimension (others stay 0). `feature`+`kind`+
 * which columns are non-zero identify the source.
 *
 * Written by: (1) the 5 LiveKit agents (POST), (2) translate-service (POST),
 * (3) speech-service (POST at synth, not route — cache-hit must not count),
 * (4) backend LLM wrapper (in-process), (5) backend Azure pron (in-process).
 *
 * The dashboard "Chi phí AI" reads this (via `dashboard_ro`) and multiplies
 * usage × a per-(kind,model) price map — cost is NOT stored here.
 *
 * Columns are snake_case (raw schema) mapped to camelCase props via `name:` —
 * do NOT reintroduce the camelCase-column bug (§6 2026-06-04 / 06-18).
 * `user_id` / `conversation_id` are VARCHAR (uuid/history-id as string).
 */
@Entity('ai_token_usage')
export class AiTokenUsage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'varchar', nullable: true })
  userId: string | null;

  @Column({ name: 'feature', type: 'varchar' })
  feature: string;

  // 'agent' (multi-dimension session) | 'llm' | 'tts' | 'stt' | 'azure'
  @Column({ name: 'kind', type: 'varchar', default: 'agent' })
  kind: string;

  @Column({ name: 'lesson_id', type: 'int', nullable: true })
  lessonId: number | null;

  @Column({ name: 'conversation_id', type: 'varchar', nullable: true })
  conversationId: string | null;

  @Column({ name: 'llm_model', type: 'varchar', nullable: true })
  llmModel: string | null;

  @Column({ name: 'llm_prompt_tokens', type: 'int', default: 0 })
  llmPromptTokens: number;

  @Column({ name: 'llm_completion_tokens', type: 'int', default: 0 })
  llmCompletionTokens: number;

  @Column({ name: 'llm_cached_tokens', type: 'int', default: 0 })
  llmCachedTokens: number;

  @Column({ name: 'tts_model', type: 'varchar', nullable: true })
  ttsModel: string | null;

  @Column({ name: 'tts_characters', type: 'int', default: 0 })
  ttsCharacters: number;

  @Column({ name: 'stt_model', type: 'varchar', nullable: true })
  sttModel: string | null;

  // STT + Azure-pron both reduce to audio SECONDS for billing.
  @Column({ name: 'stt_audio_seconds', type: 'double precision', default: 0 })
  sttAudioSeconds: number;

  // Lets a writer batch N requests into 1 row (high-volume translate/backend).
  @Column({ name: 'request_count', type: 'int', default: 1 })
  requestCount: number;

  @Column({ name: 'session_started_at', type: 'timestamptz', nullable: true })
  sessionStartedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
