import {
  Body,
  Controller,
  FileTypeValidator,
  Get,
  HttpStatus,
  MaxFileSizeValidator,
  Param,
  ParseFilePipe,
  Post,
  Query,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { FilesInterceptor } from '@nestjs/platform-express';
import { Request } from 'express';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { PaginationQueryDto } from 'src/common/dto/pagination-query.dto';
import { AdminReplySupportMessageDto } from '../dtos/admin-reply-support-message.dto';
import { MarkSupportSeenDto } from '../dtos/mark-support-seen.dto';
import { QueryAdminConversationsDto } from '../dtos/query-admin-conversations.dto';
import { AdminSupportChatService } from '../services/admin-support-chat.service';
import { SupportChatService } from '../services/support-chat.service';

@ApiTags('admin-support')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('admin/support')
export class AdminSupportChatController {
  constructor(
    private readonly supportChatService: SupportChatService,
    private readonly adminSupportChatService: AdminSupportChatService,
  ) {}

  // ----------- Inbox (đọc) -----------
  // GIỮ NGUYÊN route gửi trả lời cũ; thêm 3 route đọc/quản lý — additive, FE iOS=0.
  @Get('conversations')
  @ApiOperation({ summary: 'Admin: list conversations (filter ngày/username/userType/status, sort SLA)' })
  listConversations(@Query() query: QueryAdminConversationsDto) {
    return this.adminSupportChatService.list(query);
  }

  @Get('conversations/:conversationId/messages')
  @ApiOperation({ summary: 'Admin: full thread (đi qua SupportChatService chung)' })
  getConversationMessages(
    @Param('conversationId') conversationId: string,
    @Query() query: PaginationQueryDto,
  ) {
    // Bug 2026-06-23: markSeenByUser=false — admin xem thread KHÔNG được đánh dấu tin admin là
    // "user đã xem" (làm badge unread của user về 0 sai). Admin "đã xem" track riêng qua mark-seen.
    return this.supportChatService.getConversationMessages(conversationId, query, false);
  }

  @Post('conversations/mark-seen')
  @ApiOperation({ summary: 'Admin: đánh dấu đã đọc (cập nhật adminLastSeenAt + reset unread)' })
  markSeen(@Body() dto: MarkSupportSeenDto) {
    return this.adminSupportChatService.markSeen(dto);
  }

  @Post('conversations/:conversationId/close')
  @ApiOperation({
    summary:
      'Admin: chủ động đóng hội thoại (vd user chỉ cảm ơn sau khi được trả lời). User gửi msg mới sau đó tự re-open.',
  })
  closeConversation(@Param('conversationId') conversationId: string) {
    return this.adminSupportChatService.close(conversationId);
  }

  @Post('conversations/:conversationId/reopen')
  @ApiOperation({ summary: 'Admin: mở lại hội thoại đã đóng (hiếm dùng).' })
  reopenConversation(@Param('conversationId') conversationId: string) {
    return this.adminSupportChatService.reopen(conversationId);
  }

  // ----------- Gửi trả lời (GIỮ NGUYÊN, không đổi shape) -----------
  @Post('messages')
  @ApiOperation({ summary: 'Admin reply support message' })
  @ApiResponse({ status: 201 })
  @UseInterceptors(FilesInterceptor('files', 5))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['conversationId'],
      properties: {
        conversationId: { type: 'string', format: 'uuid' },
        content: { type: 'string' },
        files: { type: 'array', items: { type: 'string', format: 'binary' } },
      },
    },
  })
  sendReply(
    @Req() req: Request & { user: { sub?: string; role?: string } },
    @Body() dto: AdminReplySupportMessageDto,
    @UploadedFiles(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 5 * 1024 * 1024 }),
          new FileTypeValidator({ fileType: /^image\/(jpeg|png|webp|gif)$/ }),
        ],
        fileIsRequired: false,
        errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      }),
    )
    files: Express.Multer.File[],
  ) {
    const adminId = req.user?.sub ?? '00000000-0000-0000-0000-000000000000';
    return this.supportChatService.sendAdminMessage(adminId, dto, files);
  }
}
