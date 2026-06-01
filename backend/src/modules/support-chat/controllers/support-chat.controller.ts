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
import { CreateSupportMessageDto } from '../dtos/create-support-message.dto';
import { QuerySupportMessagesDto } from '../dtos/query-support-messages.dto';
import { SupportChatService } from '../services/support-chat.service';

@ApiTags('support')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('support')
export class SupportChatController {
  constructor(private readonly supportChatService: SupportChatService) {}

  @Post('conversation')
  @ApiOperation({ summary: 'Create or get support conversation of current user' })
  @ApiResponse({ status: 201 })
  createOrGetConversation(
    @Req() req: Request & { user: { sub?: string; authBypass?: string } },
    @Query('userId') userId?: string,
  ) {
    const effectiveUserId = req.user?.sub ?? userId;
    return this.supportChatService.createOrGetConversation(effectiveUserId as string);
  }

  @Post('messages')
  @UseInterceptors(FilesInterceptor('files', 5))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        content: { type: 'string' },
        files: { type: 'array', items: { type: 'string', format: 'binary' } },
      },
    },
  })
  sendMessage(
    @Req() req: Request & { user: { sub?: string; authBypass?: string } },
    @Body() dto: CreateSupportMessageDto,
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
    const effectiveUserId = req.user?.sub ?? dto.userId;
    return this.supportChatService.sendUserMessage(effectiveUserId as string, dto, files);
  }

  @Get('conversation/:conversationId/messages')
  getMessages(
    @Param('conversationId') conversationId: string,
    @Query() query: QuerySupportMessagesDto,
  ) {
    return this.supportChatService.getConversationMessages(conversationId, query);
  }
}
