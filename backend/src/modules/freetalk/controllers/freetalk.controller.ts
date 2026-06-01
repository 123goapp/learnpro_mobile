import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthGuard } from '../../../common/guards/auth.guard';
import { FreetalkService } from '../services/freetalk.service';
import { CreateFreetalkConversationDto } from '../dtos/create-freetalk-conversation.dto';
import { UpdateFreetalkNameDto } from '../dtos/update-freetalk-name.dto';
import { UpdateFreetalkExitTimeDto } from '../dtos/update-freetalk-exit-time.dto';
import { CreateFreetalkMessageDto } from '../dtos/create-freetalk-message.dto';
import { QueryFreetalkConversationDto } from '../dtos/query-freetalk-conversation.dto';
import { QueryFreetalkMessageDto } from '../dtos/query-freetalk-message.dto';
import { ConversationService } from '../services/histories-freetalk.service';

@ApiTags('freetalk')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('freetalk/conversations')
export class FreetalkController {
  constructor(
    private readonly freetalkService: FreetalkService,
    private readonly conversationService: ConversationService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create freetalk conversation' })
  @ApiResponse({ status: 201 })
  create(@Body() payload: CreateFreetalkConversationDto) {
    return this.freetalkService.createConversation(payload);
  }

  @Get()
  @ApiOperation({ summary: 'List freetalk conversations' })
  @ApiResponse({ status: 200 })
  list(@Query() query: QueryFreetalkConversationDto) {
    return this.freetalkService.listConversations(query);
  }

  @Post('/hint')
  @ApiOperation({ summary: 'Get hint from last freetalk message' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          example: 'I want to improve my English speaking skill',
        },
      },
      required: ['message'],
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Hint generated successfully',
    schema: {
      example: {
        success: true,
        data: {
          hint: 'Try using more natural expressions in your sentence.',
        },
      },
    },
  })
  getHint(@Req() req: Request, @Body() body: { message: string }) {
    const userId = (req as { user?: { sub?: string } }).user?.sub ?? '';

    return this.freetalkService.getHintFromLastMessage(userId, body.message);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get freetalk conversation detail' })
  @ApiResponse({ status: 200 })
  detail(@Param('id') id: number, @Query('userId') userId?: string) {
    return this.freetalkService.getConversationDetail(id, userId);
  }

  @Patch(':id/name')
  @ApiOperation({ summary: 'Rename freetalk conversation' })
  @ApiResponse({ status: 200 })
  rename(@Param('id') id: number, @Body() payload: UpdateFreetalkNameDto) {
    return this.freetalkService.renameConversation(id, payload);
  }

  @Patch(':id/exit-time')
  @ApiOperation({ summary: 'Update freetalk exit time' })
  @ApiResponse({ status: 200 })
  updateExitTime(@Param('id') id: number, @Body() payload: UpdateFreetalkExitTimeDto) {
    return this.freetalkService.updateExitTime(id, payload);
  }

  @Post(':id/summary-initial')
  @ApiOperation({
    summary: 'Generate initial summary (title + unicode icon) for a freetalk conversation',
  })
  @ApiResponse({ status: 200 })
  summaryInitial(@Param('id') id: number, @Query('userId') userId: string) {
    return this.conversationService.summarizeInitial(id, userId);
  }

  @Post(':id/summary')
  @ApiOperation({ summary: 'Summarize latest 10 user/AI message pairs' })
  @ApiResponse({ status: 200 })
  summaryLatest(@Param('id') id: number) {
    return this.freetalkService.summarizeLatest(id);
  }

  @Post(':id/messages')
  @ApiOperation({ summary: 'Add freetalk message' })
  @ApiResponse({ status: 201 })
  addMessage(@Param('id') id: number, @Body() payload: CreateFreetalkMessageDto) {
    return this.freetalkService.addMessage(id, payload);
  }

  @Get(':id/messages')
  @ApiOperation({ summary: 'Get freetalk messages' })
  @ApiResponse({ status: 200 })
  listMessages(@Param('id') id: number, @Query() query: QueryFreetalkMessageDto) {
    return this.conversationService.getMessages(id, query);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete freetalk conversation' })
  @ApiResponse({ status: 200 })
  remove(@Param('id') id: number) {
    return this.freetalkService.deleteConversation(id);
  }
}
