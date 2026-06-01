import {
  Body,
  Controller,
  Delete,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { InternalAgentGuard } from '@modules/agent-context/guards/internal-agent.guard';
import { FreetalkService } from '../services/freetalk.service';
import { ConversationService } from '../services/histories-freetalk.service';
import { CreateFreetalkMessageDto } from '../dtos/create-freetalk-message.dto';
import { UpdateFreetalkExitTimeDto } from '../dtos/update-freetalk-exit-time.dto';

/**
 * Internal Freetalk endpoints used by the Python `agent-freetalk`
 * worker for per-turn persistence + summary refresh + exit-time
 * stamping.
 *
 * Guard: `InternalAgentGuard` validates `X-Internal-Key` against
 * `INTERNAL_AGENT_KEY` env. Distinct from the user-facing
 * `/freetalk/conversations/*` routes (Bearer JWT) so the agent can
 * write without holding a learner's session token.
 *
 * Each route just delegates to the same `FreetalkService` methods the
 * user-facing controller uses — keeps caching / invalidation /
 * validation logic in one place.
 *
 * 2026-06-01 bug context: before this controller existed, the agent
 * was POST-ing to the AuthGuard-protected routes and getting 401 on
 * every turn. As a result `progress_freetalk` stayed empty, the iOS
 * history UI showed conversations with 0 messages, and the
 * welcome-back summary had nothing to summarize.
 */
@ApiTags('Internal: Freetalk')
@UseGuards(InternalAgentGuard)
@Controller('internal/freetalk/conversations')
export class InternalFreetalkController {
  constructor(
    private readonly freetalkService: FreetalkService,
    private readonly conversationService: ConversationService,
  ) {}

  @Post(':id/messages')
  @ApiOperation({
    summary: 'Agent: persist a turn (user OR ai) on a Freetalk conversation',
  })
  async addMessage(
    @Param('id') id: number,
    @Body() body: CreateFreetalkMessageDto,
  ) {
    return this.freetalkService.addMessage(Number(id), body);
  }

  @Post(':id/summary')
  @ApiOperation({ summary: 'Agent: trigger / refresh rolling summary' })
  async triggerSummary(@Param('id') id: number) {
    return this.freetalkService.summarizeLatest(Number(id));
  }

  @Patch(':id/exit-time')
  @ApiOperation({ summary: 'Agent: stamp exitedAt when participant disconnects' })
  async updateExitTime(
    @Param('id') id: number,
    @Body() body: UpdateFreetalkExitTimeDto,
  ) {
    return this.freetalkService.updateExitTime(Number(id), body);
  }

  /**
   * LLM-generate the conversation title + icon from the chat so far.
   *
   * Called by the Freetalk agent after the 3rd user turn is persisted
   * to replace the placeholder "Trò chuyện HH:mm DD/MM" name (which
   * the token endpoint seeds at create-time) with a topic-based one
   * like "Du lịch Đà Lạt 🏔️" or "Sở thích phim ảnh 🎬".
   *
   * `force=true` bypasses both the cache + the "name already set"
   * early-return — that's the whole reason this endpoint exists
   * separately from the user-facing `POST :id/summary-initial`. The
   * user-facing one keeps user-edited names sticky; the agent-side
   * one INTENDS to overwrite.
   */
  @Post(':id/summary-initial')
  @ApiOperation({
    summary:
      'Agent: LLM-generate (force) the conversation title + icon from chat history',
  })
  async summaryInitial(
    @Param('id') id: number,
    @Query('userId') userId: string,
  ) {
    return this.conversationService.summarizeInitial(Number(id), userId, {
      force: true,
    });
  }

  /**
   * Discard an under-2-turn Freetalk conversation.
   *
   * Per UX call: if the user enters Freetalk and leaves before saying
   * 2 meaningful turns, we don't want the row littering the "Gần đây"
   * history list. The agent calls this on `participant_disconnected`
   * when its user-turn count is under the threshold.
   *
   * Backend issues a soft delete via the existing
   * `FreetalkService.deleteConversation` (TypeORM cascades to
   * `progress_freetalk` per the entity's OneToMany config). iOS list
   * endpoint already filters `deletedAt IS NULL`, so the row vanishes
   * on next pull.
   */
  @Delete(':id')
  @ApiOperation({ summary: 'Agent: discard a short-session conversation' })
  async discardConversation(@Param('id') id: number) {
    return this.freetalkService.deleteConversation(Number(id));
  }
}
