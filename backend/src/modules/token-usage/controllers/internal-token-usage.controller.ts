import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { InternalAgentGuard } from '@modules/agent-context/guards/internal-agent.guard';

import { RecordTokenUsageDto } from '../dtos/record-token-usage.dto';
import { TokenUsageService } from '../services/token-usage.service';

/**
 * Internal endpoint called by ALL 5 Python LiveKit agents (learnpath /
 * roleplay / learndemo / freetalk / livetranslate) ONCE per session on
 * shutdown, carrying `UsageCollector.get_summary()` aggregates (LLM/TTS/STT).
 * Feeds the dashboard "Chi phí AI".
 *
 * Guard: `InternalAgentGuard` validates `X-Internal-Key` against the
 * `INTERNAL_AGENT_KEY` env — same as `InternalEvaluationController`; NOT
 * exposed to the public iOS API. The service swallows DB errors, so this
 * always returns 200 fast and never blocks the agent.
 *
 * Contract: HANDOFF_LEARNPRO_token_usage_instrument.md PHẦN 2. Full path with
 * the global `learn-pro/v1` prefix = `POST /learn-pro/v1/internal/token-usage`.
 */
@ApiTags('Internal: Token usage')
@UseGuards(InternalAgentGuard)
@Controller('internal/token-usage')
export class InternalTokenUsageController {
  constructor(private readonly tokenUsageService: TokenUsageService) {}

  @Post()
  @ApiOperation({
    summary: 'Agent: record one session aggregate of LLM/TTS/STT usage',
  })
  async record(@Body() dto: RecordTokenUsageDto) {
    await this.tokenUsageService.record(dto);
    return { success: true };
  }
}
