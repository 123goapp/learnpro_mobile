import {
  Body,
  Controller,
  FileTypeValidator,
  HttpStatus,
  MaxFileSizeValidator,
  ParseFilePipe,
  Post,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
  Req,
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
import { AdminReplySupportMessageDto } from '../dtos/admin-reply-support-message.dto';
import { SupportChatService } from '../services/support-chat.service';

@ApiTags('admin-support')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('admin/support')
export class AdminSupportChatController {
  constructor(private readonly supportChatService: SupportChatService) {}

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
