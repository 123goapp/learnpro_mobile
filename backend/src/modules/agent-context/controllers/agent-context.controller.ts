import {
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { AgentContextService } from '../services/agent-context.service';
import { InternalAgentGuard } from '../guards/internal-agent.guard';

/**
 * Internal endpoint dành riêng cho LiveKit agent (Tab 1 + RolePlay).
 * Bảo vệ bằng header `X-Internal-Key` (env INTERNAL_AGENT_KEY).
 * FE iOS KHÔNG gọi endpoint này.
 */
@ApiTags('Internal: Agent Context')
@UseGuards(InternalAgentGuard)
@Controller('internal/agent-context')
export class AgentContextController {
  constructor(private readonly agentContextService: AgentContextService) {}

  @Get('learning/:lessonId')
  @ApiOperation({ summary: 'Get learning context (raw + curated) for a lesson' })
  async getLearningContext(
    @Param('lessonId') lessonId: number,
    @Query('userId') userId?: string,
  ) {
    return this.agentContextService.getLearningContext(
      Number(lessonId),
      userId,
    );
  }

  /**
   * Demo Learning ("Học thử") — used by the `agent-learndemo` Python worker
   * (registered as `demo-agent`) on entrypoint. There is NO lessonId: the
   * worker resolves the single trial lesson from the user's Survey choices
   * (CEFR level + first achievement → goal). Returns the demo content +
   * user (native/response language, name, resolved level/goal) + selected
   * tutor so the worker renders its 5-step prompt in one round-trip.
   *
   * `userId` is required (the demo token dispatches with only userId in job
   * metadata). Throws a clear error when the (level, goal) can't be resolved
   * — no silent guessing.
   */
  @Get('demo')
  @ApiOperation({
    summary:
      'Get demo learning context (trial lesson resolved from survey level + goal)',
  })
  async getDemoContext(@Query('userId') userId: string) {
    return this.agentContextService.getDemoContext(userId);
  }

  @Get('roleplay/:roleplayId')
  @ApiOperation({ summary: 'Get roleplay context (raw + curated + parent lesson) for a roleplay' })
  async getRoleplayContext(
    @Param('roleplayId') roleplayId: number,
    @Query('userId') userId?: string,
  ) {
    return this.agentContextService.getRoleplayContext(
      Number(roleplayId),
      userId,
    );
  }

  /**
   * Freetalk — used by `agent-freetalk` Python worker on entrypoint.
   * Returns the full bundle (user + character/tutor + recent messages +
   * latest summary + time-away) so the worker can render its prompt
   * and pick a natural welcome-back greeting in one round-trip.
   *
   * The `conversationId` is the FreetalkHistory primary key — iOS
   * gets it when creating the conversation via
   * `POST /freetalk/conversations`. The token endpoint embeds it into
   * LiveKit job metadata; the worker passes it here.
   */
  @Get('freetalk/:conversationId')
  @ApiOperation({
    summary:
      'Get freetalk context (user + tutor/character + recent messages + summary + time-away)',
  })
  async getFreetalkContext(
    @Param('conversationId') conversationId: number,
    @Query('userId') userId?: string,
  ) {
    return this.agentContextService.getFreetalkContext(
      Number(conversationId),
      userId,
    );
  }
}
