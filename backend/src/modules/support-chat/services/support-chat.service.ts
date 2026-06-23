import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';
import { CacheKeyRegistry } from 'src/common/cache/cache-key.registry';
import { CacheTtlRegistry } from 'src/common/cache/cache-ttl.registry';
import { CacheService } from 'src/common/cache/cache.service';
import { PaginationQueryDto } from 'src/common/dto/pagination-query.dto';
import { SortOrder } from 'src/common/enums/sort-order.enum';
import { buildPagination } from 'src/common/utils/pagination.util';
import { DataSource, Repository } from 'typeorm';
import { AdminReplySupportMessageDto } from '../dtos/admin-reply-support-message.dto';
import { CreateSupportMessageDto } from '../dtos/create-support-message.dto';
import { SupportConversation } from '../entities/support-conversation.entity';
import { SupportMessage, SupportSenderType } from '../entities/support-message.entity';
import { SupportMessageAttachment } from '../entities/support-message-attachment.entity';
import { User } from '@modules/user/entities/user.entity';

@Injectable()
export class SupportChatService {
  private readonly s3: S3Client;
  private readonly bucket: string;
  private readonly dnsRecordName: string;

  constructor(
    @InjectRepository(SupportConversation)
    private readonly conversationRepo: Repository<SupportConversation>,
    @InjectRepository(SupportMessage)
    private readonly messageRepo: Repository<SupportMessage>,
    @InjectRepository(SupportMessageAttachment)
    private readonly attachmentRepo: Repository<SupportMessageAttachment>,
    private readonly dataSource: DataSource,
    private readonly cacheService: CacheService,
    private readonly cacheInvalidation: CacheInvalidationService,
    private readonly configService: ConfigService,
  ) {
    this.bucket = this.configService.get<string>('R2_BUCKET_NAME') ?? '';
    this.dnsRecordName = this.configService.get<string>('DNS_RECORD_NAME') ?? '';
    this.s3 = new S3Client({
      region: this.configService.get<string>('R2_REGION'),
      endpoint: this.configService.get<string>('R2_ENDPOINT'),
      credentials: {
        accessKeyId: this.configService.get<string>('R2_ACCESS_KEY') ?? '',
        secretAccessKey: this.configService.get<string>('R2_SECRET_KEY') ?? '',
      },
    });
  }

  private sanitizeFileName(fileName: string) {
    return fileName
      .replace(/\s+/g, '-')
      .replace(/[^a-zA-Z0-9._-]/g, '')
      .toLowerCase();
  }

  private normalizeTimeZone(timeZone: string) {
    const zone = (timeZone || '').trim();
    const match = zone.match(/^GMT\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/i);
    if (!match) return zone || 'UTC';

    const sign = match[1] === '+' ? '-' : '+';
    const hour = match[2].padStart(2, '0');
    const minute = (match[3] || '00').padStart(2, '0');
    return `${sign}${hour}:${minute}`;
  }

  private formatDateToTimeZone(date: Date | null | undefined, timeZone: string) {
    if (!date) return null;
    const normalizedTimeZone = this.normalizeTimeZone(timeZone);

    try {
      return new Intl.DateTimeFormat('sv-SE', {
        timeZone: normalizedTimeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(date);
    } catch {
      return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'UTC',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(date);
    }
  }

  private mapDateByTimeZone<T extends { createdAt?: Date; updatedAt?: Date }>(
    data: T,
    timeZone: string,
  ) {
    return {
      ...data,
      createdAt: this.formatDateToTimeZone(data.createdAt, timeZone),
      updatedAt: this.formatDateToTimeZone(data.updatedAt, timeZone),
    };
  }

  private async uploadAttachmentToR2(conversationId: string, file: Express.Multer.File) {
    if (!this.bucket || !this.dnsRecordName) {
      throw new InternalServerErrorException('R2 configuration is missing');
    }

    const safeName = this.sanitizeFileName(file.originalname || 'file');
    const key = `support-chat/${conversationId}/${Date.now()}-${safeName}`;

    try {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: file.buffer,
          ContentType: file.mimetype,
        }),
      );
      // 2026-06-16: DNS_RECORD_NAME là custom domain ĐẦY ĐỦ đã bind vào bucket →
      // dùng THẲNG, KHÔNG ghép `${this.bucket}.` (host `{bucket}.{DNS}` không
      // resolve → ảnh đính kèm hỏng khi vào lại). Giống fix avatar §6 2026-06-11.
      return `https://${this.dnsRecordName}/${key}`;
    } catch {
      throw new InternalServerErrorException('Failed to upload attachment');
    }
  }

  async createOrGetConversation(userId: string) {
    if (!userId) throw new BadRequestException('userId is required');
    const cacheKey = CacheKeyRegistry.supportConversationByUser(userId);
    const conversation = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.profile(),
      async () => {
        let found = await this.conversationRepo.findOne({ where: { userId } });
        if (!found) {
          found = await this.conversationRepo.save(
            this.conversationRepo.create({ userId, adminUnreadCount: 0, userUnreadCount: 0 }),
          );
        }
        return found;
      },
    );
    return { success: true, message: 'FETCH_SUCCESS', data: conversation };
  }

  private validatePayload(content?: string, files?: Express.Multer.File[]) {
    const hasContent = Boolean(content?.trim());
    const hasFiles = Boolean(files?.length);
    if (!hasContent && !hasFiles)
      throw new BadRequestException('Message content or files is required');
  }

  async sendUserMessage(
    userId: string,
    dto: CreateSupportMessageDto,
    files: Express.Multer.File[] = [],
  ) {
    this.validatePayload(dto.content, files);
    const conversation = await this.createOrGetConversation(userId).then((res) => res.data);

    const result = await this.dataSource.transaction(async (manager) => {
      const message = await manager.save(
        SupportMessage,
        manager.create(SupportMessage, {
          conversationId: conversation.id as string,
          senderId: userId,
          senderType: SupportSenderType.USER,
          content: dto.content?.trim() || null,
        }),
      );

      if (files.length > 0) {
        const uploadedFiles = await Promise.all(
          files.map(async (file) => ({
            file,
            fileUrl: await this.uploadAttachmentToR2(conversation.id as string, file),
          })),
        );

        const attachments = uploadedFiles.map(({ file, fileUrl }) =>
          manager.create(SupportMessageAttachment, {
            messageId: message.id as string,
            fileUrl,
            fileType: file.mimetype,
            originalName: file.originalname,
            size: file.size,
          }),
        );
        await manager.save(SupportMessageAttachment, attachments);
      }

      conversation.lastMessageId = message.id;
      conversation.lastMessageAt = message.createdAt ?? new Date();
      conversation.lastMessagePreview = dto.content?.trim() || '[image]';
      conversation.adminUnreadCount = Number(conversation.adminUnreadCount ?? 0) + 1;
      await manager.save(SupportConversation, conversation);

      return message;
    });

    await this.cacheInvalidation.invalidateSupportChat(userId, conversation.id);
    return { success: true, message: 'CREATE_SUCCESS', data: result };
  }

  async sendAdminMessage(
    adminId: string,
    dto: AdminReplySupportMessageDto,
    files: Express.Multer.File[] = [],
  ) {
    this.validatePayload(dto.content, files);
    const conversation = await this.conversationRepo.findOne({ where: { id: dto.conversationId } });
    if (!conversation) throw new NotFoundException('Conversation not found');

    const result = await this.dataSource.transaction(async (manager) => {
      const message = await manager.save(
        SupportMessage,
        manager.create(SupportMessage, {
          conversationId: conversation.id as string,
          senderId: adminId,
          senderType: SupportSenderType.ADMIN,
          content: dto.content?.trim() || null,
          isSeenByUser: false,
        }),
      );

      if (files.length > 0) {
        const uploadedFiles = await Promise.all(
          files.map(async (file) => ({
            file,
            fileUrl: await this.uploadAttachmentToR2(conversation.id as string, file),
          })),
        );

        const attachments = uploadedFiles.map(({ file, fileUrl }) =>
          manager.create(SupportMessageAttachment, {
            messageId: message.id as string,
            fileUrl,
            fileType: file.mimetype,
            originalName: file.originalname,
            size: file.size,
          }),
        );
        await manager.save(SupportMessageAttachment, attachments);
      }

      conversation.adminId = adminId;
      conversation.lastMessageId = message.id;
      conversation.lastMessageAt = message.createdAt ?? new Date();
      conversation.lastMessagePreview = dto.content?.trim() || '[image]';
      conversation.userUnreadCount = Number(conversation.userUnreadCount ?? 0) + 1;
      await manager.save(SupportConversation, conversation);

      return message;
    });

    await this.cacheInvalidation.invalidateSupportChat(conversation.userId, conversation.id);
    return { success: true, message: 'CREATE_SUCCESS', data: result };
  }

  async countUnreadAdminMessages(userId: string) {
    const conversation = await this.conversationRepo.findOne({ where: { userId }, select: ['id'] });
    if (!conversation?.id) return 0;

    return this.messageRepo.count({
      where: {
        conversationId: conversation.id,
        senderType: SupportSenderType.ADMIN,
        isSeenByUser: false,
      },
    });
  }

  // Bug 2026-06-23: `markSeenByUser` CHỈ true khi CHÍNH USER mở hội thoại (support-chat.controller).
  // ADMIN xem thread (admin panel, admin-support-chat.controller) PHẢI truyền false — nếu không, admin
  // mở để đọc/trả lời sẽ đánh dấu CHÍNH tin admin là "user đã xem" (isSeenByUser=true) →
  // countUnreadAdminMessages = 0 → badge `unreadAdminMessages` (getProfileSettings) của user LUÔN 0
  // dù user chưa đọc.
  async getConversationMessages(
    conversationId: string,
    query: PaginationQueryDto,
    markSeenByUser = true,
  ) {
    const conversation = await this.conversationRepo.findOne({ where: { id: conversationId } });
    if (!conversation) throw new NotFoundException('Conversation not found');

    if (markSeenByUser) {
      await this.messageRepo.update(
        {
          conversationId,
          senderType: SupportSenderType.ADMIN,
          isSeenByUser: false,
        },
        { isSeenByUser: true },
      );
    }

    await this.cacheInvalidation.invalidateSupportChat(conversation.userId, conversationId);

    const user = await this.dataSource
      .getRepository(User)
      .findOne({ where: { id: conversation.userId }, select: ['id', 'timeZone'] });
    const timeZone = user?.timeZone || 'UTC';

    const qb = this.messageRepo
      .createQueryBuilder('message')
      .leftJoinAndSelect('message.attachments', 'attachments')
      .where('message.conversationId = :conversationId', { conversationId })
      .andWhere('message.deletedAt IS NULL');

    const cacheQuery = {
      page: query.page,
      limit: query.limit,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
      timeZone,
    };
    const cacheKey = CacheKeyRegistry.supportConversationMessages(
      conversationId,
      CacheKeyRegistry.hashObject(cacheQuery),
    );
    const data = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.profile(),
      async () => {
        const pagination = await buildPagination(qb, {
          ...query,
          sortBy: 'createdAt',
          sortOrder: SortOrder.DESC,
        });

        return {
          ...pagination,
          items: pagination.items.map((item) => ({
            ...this.mapDateByTimeZone(item, timeZone),
            attachments: (item.attachments || []).map((attachment) =>
              this.mapDateByTimeZone(attachment, timeZone),
            ),
          })),
        };
      },
    );
    return { success: true, message: 'FETCH_SUCCESS', data };
  }
}
