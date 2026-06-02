import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsString, IsNotEmpty } from 'class-validator';

import { InternalAgentGuard } from '@modules/agent-context/guards/internal-agent.guard';
import { EvaluationService } from '../services/evaluation.service';

class RefreshUserSummaryDto {
  @IsString()
  @IsNotEmpty()
  userId: string;
}

/**
 * Internal evaluation endpoints called by the Python LiveKit agents
 * (`agent-roleplay`, `agent-learnpath`) after they persist a per-utterance
 * `evaluation_histories` row via direct SQL.
 *
 * Guard: `InternalAgentGuard` validates `X-Internal-Key` against the
 * `INTERNAL_AGENT_KEY` env. Distinct from the user-facing
 * `/evaluation/*` routes (Bearer JWT) so the agent can trigger backend
 * side-effects without holding a learner's session token.
 *
 * 2026-06-03 bug context: the LiveKit agents bypass the REST
 * `/evaluation/roleplay` path (which calls `afterEvaluationHistorySaved`
 * → `updateOverallUserSummary` → recompute `user_evaluation_summaries`)
 * and INSERT eval rows directly. Without this endpoint the Home-screen
 * skill scores stayed frozen at the pre-LiveKit snapshot — typically all
 * zero for users who only used LiveKit-driven roleplay/learning.
 */
@ApiTags('Internal: Evaluation')
@UseGuards(InternalAgentGuard)
@Controller('internal/evaluation')
export class InternalEvaluationController {
  constructor(private readonly evaluationService: EvaluationService) {}

  @Post('refresh-user-summary')
  @ApiOperation({
    summary:
      'Agent: trigger recompute of user_evaluation_summaries.dimensions for a user',
  })
  async refreshUserSummary(@Body() body: RefreshUserSummaryDto) {
    await this.evaluationService.refreshUserSummary(body.userId);
    return { success: true };
  }
}
