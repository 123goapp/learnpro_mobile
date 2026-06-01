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
