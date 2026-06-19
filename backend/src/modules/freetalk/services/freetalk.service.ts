import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { OpenAIService } from '@modules/openai/services/openai.service';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import moment from 'moment-timezone';
import { RedisCronService } from 'src/redis-cron/redis-cron.service';
import { Repository } from 'typeorm';
import { CacheInvalidationService } from '../../../common/cache/cache-invalidation.service';
import { CacheKeyRegistry } from '../../../common/cache/cache-key.registry';
import { CacheTtlRegistry } from '../../../common/cache/cache-ttl.registry';
import { CacheService } from '../../../common/cache/cache.service';
import { API_MESSAGE } from '../../../common/constants/api-message.constant';
import { Profile } from '../../profile/entities/profile.entity';
import { CoinService } from '../../coin/services/coin.service';
import { CoinTransactionSource } from '../../coin/entities/coin-transaction.entity';
import { User } from '../../user/entities/user.entity';
import { FREETALK_MESSAGE, FreetalkHistoryType, FreetalkUserType } from '../const/freetalk.const';
import { CreateFreetalkConversationDto } from '../dtos/create-freetalk-conversation.dto';
import { CreateFreetalkMessageDto } from '../dtos/create-freetalk-message.dto';
import { QueryFreetalkConversationDto } from '../dtos/query-freetalk-conversation.dto';
import { UpdateFreetalkExitTimeDto } from '../dtos/update-freetalk-exit-time.dto';
import { UpdateFreetalkNameDto } from '../dtos/update-freetalk-name.dto';
import { FreetalkHistory } from '../entities/freetalk-history.entity';
import { ProgressFreetalk } from '../entities/progress-freetalk.entity';
import { FreetalkSummaryResult } from '../interfaces/freetalk.interface';

@Injectable()
export class FreetalkService {
  constructor(
    @InjectRepository(FreetalkHistory)
    private readonly historyRepo: Repository<FreetalkHistory>,
    @InjectRepository(ProgressFreetalk)
    private readonly progressRepo: Repository<ProgressFreetalk>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Profile)
    private readonly profileRepo: Repository<Profile>,
    private readonly cacheService: CacheService,
    private readonly cacheInvalidation: CacheInvalidationService,
    private readonly openaiService: OpenAIService,
    private readonly logger: WinstonLoggerService,
    private readonly redisCronService: RedisCronService,
    private readonly coinService: CoinService,
  ) {}

  async createConversation(dto: CreateFreetalkConversationDto) {
    const user = await this.userRepo.findOne({ where: { id: dto.userId } });
    if (!user) {
      throw new BadRequestException(FREETALK_MESSAGE.USER_NOT_FOUND);
    }

    const type = dto.type ?? FreetalkHistoryType.FREETALK;
    const history = this.historyRepo.create({
      userId: dto.userId,
      name: dto.name?.trim() || null,
      icon: null,
      timezone: dto.timezone ?? null,
      type,
      startedAt: new Date(),
      lastMessageAt: null,
      exitedAt: null,
    });

    const saved = await this.historyRepo.save(history);
    await this.cacheInvalidation.invalidateFreetalk(dto.userId, saved.id, type);

    return {
      success: true,
      message: API_MESSAGE.CREATE_SUCCESS,
      data: saved,
    };
  }

  async listConversations(query: QueryFreetalkConversationDto) {
    const type = query.type ?? FreetalkHistoryType.FREETALK;
    const cacheKey = CacheKeyRegistry.freetalkList(query.userId, type, query);
    const data = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.freetalkList(),
      async () => {
        const qb = this.historyRepo.createQueryBuilder('history');
        qb.where('history.userId = :userId', { userId: query.userId });
        qb.andWhere('history.type = :type', { type });
        // 2026-06-18: CHỈ trả conversation user ĐÃ THỰC SỰ nói (≥1 lượt 'user').
        // Loại "hội thoại ảo": (a) orphan do BE bootstrap dư khi FE mint token
        // trùng (race reconnect) → 0 message; (b) "AI nói câu mở đầu rồi thoát"
        // → 0 lượt user. Trước đây list trả cả phantom → client thấy rồi agent
        // discard xóa sau → LỆCH, không remove được. Lọc ở tầng hiển thị = chặn
        // triệt để bất kể timing xóa. ⚠️ progress_freetalk."userType" camelCase
        // → phải QUOTE; history_id snake.
        qb.andWhere(
          `EXISTS (SELECT 1 FROM progress_freetalk pf
                   WHERE pf.history_id = history.id AND pf."userType" = 'user')`,
        );
        qb.orderBy('history.lastMessageAt', 'DESC', 'NULLS LAST')
          .addOrderBy('history.updatedAt', 'DESC')
          .addOrderBy('history.createdAt', 'DESC');

        if (!query.all) {
          qb.limit(query.limit ?? 20);
        }

        return await qb.getMany();
      },
    );

    return {
      success: true,
      message: API_MESSAGE.FETCH_SUCCESS,
      data,
    };
  }

  async getConversationDetail(id: number, userId?: string) {
    const cacheKey = CacheKeyRegistry.freetalkDetail(id);
    const entity = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.freetalkDetail(),
      async () => {
        const history = await this.historyRepo.findOne({
          where: userId ? { id, userId } : { id },
        });
        if (!history) {
          throw new NotFoundException(FREETALK_MESSAGE.NOT_FOUND);
        }
        return history;
      },
    );

    return {
      success: true,
      message: API_MESSAGE.FETCH_SUCCESS,
      data: entity,
    };
  }

  async findOrCreateFreetalkHistory(userId: string, freetalkId: number): Promise<FreetalkHistory> {
    let history = await this.historyRepo.findOne({
      where: {
        userId,
        id: freetalkId,
      },
    });

    if (history) {
      return history;
    }

    history = this.historyRepo.create({
      userId,
      id: freetalkId,
      name: `Freetalk ${freetalkId}`,
      startedAt: new Date(),
      lastMessageAt: new Date(),
    });

    return await this.historyRepo.save(history);
  }

  async renameConversation(id: number, dto: UpdateFreetalkNameDto) {
    const history = await this.getHistoryOrFail(id);
    history.name = dto.name.trim();
    const saved = await this.historyRepo.save(history);
    await this.cacheInvalidation.invalidateFreetalk(history.userId, history.id, history.type);

    return {
      success: true,
      message: API_MESSAGE.UPDATE_SUCCESS,
      data: saved,
    };
  }

  async deleteConversation(id: number) {
    const history = await this.getHistoryOrFail(id);
    await this.historyRepo.remove(history);
    await this.cacheInvalidation.invalidateFreetalk(history.userId, history.id, history.type);

    return {
      success: true,
      message: API_MESSAGE.DELETE_SUCCESS,
      data: { id },
    };
  }

  async updateExitTime(id: number, dto: UpdateFreetalkExitTimeDto) {
    const history = await this.getHistoryOrFail(id, dto.userId);
    const timeZone = await this.resolveUserTimezone(dto.userId);
    history.exitedAt = moment.tz(timeZone).toDate();
    const saved = await this.historyRepo.save(history);
    await this.cacheInvalidation.invalidateFreetalk(dto.userId, history.id, history.type);

    return {
      success: true,
      message: API_MESSAGE.UPDATE_SUCCESS,
      data: saved,
    };
  }

  async addMessage(conversationId: number, dto: CreateFreetalkMessageDto) {
    const history = await this.getHistoryOrFail(conversationId);
    const text = dto.text.trim();
    if (!text) {
      throw new BadRequestException('text is required');
    }

    let sequence = dto.sequence;
    if (!sequence || sequence < 1) {
      const raw = await this.progressRepo
        .createQueryBuilder('progress')
        .select('MAX(progress.sequence)', 'max')
        .where('progress.historyId = :historyId', { historyId: conversationId })
        .getRawOne<{ max?: string }>();
      sequence = Number(raw?.max ?? 0) + 1;
    }

    const progress = this.progressRepo.create({
      historyId: conversationId,
      userType: dto.userType,
      text,
      sequence,
    });
    const saved = await this.progressRepo.save(progress);

    const now = new Date();
    history.lastMessageAt = now;
    if (!history.startedAt) {
      history.startedAt = now;
    }
    await this.historyRepo.save(history);

    await this.cacheInvalidation.invalidateFreetalk(history.userId, history.id, history.type);

    return {
      success: true,
      message: API_MESSAGE.CREATE_SUCCESS,
      data: saved,
    };
  }

  async summarizeLatest(conversationId: number) {
    const cacheKey = CacheKeyRegistry.freetalkSummaryLatest(conversationId);
    const data = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.freetalkSummaryLatest(),
      async () => {
        const pairs = await this.getLatestMessagePairs(conversationId, 10);
        if (pairs.length === 0) {
          return { conversationId, summary: '' };
        }

        const prompt = this.buildLatestSummaryPrompt(pairs);
        const summary = await this.openaiService.callPrompt(prompt, {
          temperature: 0.3,
          max_completion_tokens: 180,
        });

        return { conversationId, summary };
      },
    );

    return {
      success: true,
      message: FREETALK_MESSAGE.SUMMARY_SUCCESS,
      data,
    };
  }

  async getHistoryOrFail(id: number, userId?: string) {
    const history = await this.historyRepo.findOne({
      where: userId ? { id, userId } : { id },
    });
    if (!history) {
      throw new NotFoundException(FREETALK_MESSAGE.NOT_FOUND);
    }
    return history;
  }

  async resolveNativeLanguage(userId: string): Promise<string> {
    const [profile, user] = await Promise.all([
      this.profileRepo.findOne({ where: { userId } }),
      this.userRepo.findOne({ where: { id: userId } }),
    ]);

    return profile?.nativeLanguage?.trim() || user?.nativeLanguage?.trim() || 'English';
  }

  async getHintFromLastMessage(userId: string, message: string) {
    if (!userId) {
      throw new BadRequestException('userId is required');
    }

    const nativeLanguage = await this.resolveNativeLanguage(userId);

    if (!message || !message.trim()) {
      return {
        success: true,
        message: API_MESSAGE.FETCH_SUCCESS,
        data: {
          hint: this.fallbackHint(nativeLanguage),
          lastMessage: null,
          nativeLanguage,
        },
      };
    }

    const prompt = this.buildHintPrompt(message, nativeLanguage);

    // Bug 2026-06-05 (hint trừ 20): the iOS client ALSO deducts via
    // POST /coins/spend (spend_hint, -10) after receiving the hint. Deducting
    // here too double-charged (-20). FE /coins/spend is the single source of
    // truth → do NOT deduct here.

    try {
      const hint = await this.openaiService.callPrompt(prompt, {
        temperature: 0.2,
        max_completion_tokens: 80,
      });

      return {
        success: true,
        message: API_MESSAGE.FETCH_SUCCESS,
        data: {
          hint: hint.trim(),
          nativeLanguage,
        },
      };
    } catch (err) {
      this.logger.error(`[Freetalk] Failed to get hint: ${String(err)}`, String(err));
      return {
        success: true,
        message: API_MESSAGE.FETCH_SUCCESS,
        data: {
          hint: this.fallbackHint(nativeLanguage),
          nativeLanguage,
        },
      };
    }
  }

  private buildHintPrompt(lastMessage: string, nativeLanguage: string) {
    return `
You are a speaking coach.
Based on the last freetalk message below, suggest one short next reply for the user.

Last message:
"${lastMessage}"

Rules:
- Output only 1 short sentence.
- Keep it natural and easy to say aloud.
- Write strictly in this language: ${nativeLanguage}.
- No markdown, no bullets, no quotes.
`.trim();
  }

  private fallbackHint(nativeLanguage: string) {
    if (nativeLanguage.toLowerCase().startsWith('vi')) {
      return 'Bạn có thể trả lời ngắn gọn về ý chính và thêm một câu hỏi để nối tiếp cuộc trò chuyện.';
    }
    return 'Give a short reply to the main point and add one follow-up question to continue.';
  }

  buildInitialSummaryPrompt(sample: string, nativeLanguage = 'English') {
    // The title surfaces on iOS history list under "Gần đây". User
    // expects it in their NATIVE language (Vietnamese for vi users) —
    // not English, not the bilingual mix used during the chat. The
    // explicit "Target title language" line stops the LLM from
    // defaulting to English just because the sample text was English.
    return `
You are naming a conversation. Read the first meaningful messages and generate:
- "name": a short chat title (max 6 words) — MUST be written in ${nativeLanguage}, regardless of the language used in the conversation sample below.
- "icon": a single unicode emoji that fits the topic.

Return JSON only in this format:
{"name":"...","icon":"..."}

Target title language: ${nativeLanguage}

Conversation:
${sample}
`;
  }
  buildLatestSummaryPrompt(pairs: Array<{ user: string; ai: string }>) {
    const blocks = pairs
      .map((pair, idx) => `Pair ${idx + 1}:\nUser: ${pair.user}\nAI: ${pair.ai}`)
      .join('\n\n');

    return `
Summarize the following conversation pairs in 2-4 concise sentences.
Focus on key topics, decisions, and next steps.

${blocks}
`;
  }

  parseSummaryResult(raw: string): FreetalkSummaryResult {
    try {
      const parsed = JSON.parse(raw) as Partial<FreetalkSummaryResult>;
      const name = typeof parsed?.name === 'string' ? parsed.name.trim() : '';
      const icon = typeof parsed?.icon === 'string' ? parsed.icon.trim() : '';
      return {
        name: this.sanitizeName(name),
        icon: this.sanitizeIcon(icon),
      };
    } catch (err) {
      this.logger.warn(`[Freetalk] Failed to parse summary JSON: ${String(err)}`);
      return {
        name: 'New Chat',
        icon: '💬',
      };
    }
  }

  private sanitizeName(name: string) {
    const trimmed = name.trim();
    if (!trimmed) return 'New Chat';
    return trimmed.length > 60 ? trimmed.slice(0, 60).trim() : trimmed;
  }

  private sanitizeIcon(icon: string) {
    if (!icon) return '💬';
    const trimmed = icon.trim();
    const emojiRegex = /\p{Extended_Pictographic}/u;
    if (!emojiRegex.test(trimmed)) return '💬';
    if (trimmed.length > 4) return '💬';
    return trimmed;
  }

  private async getLatestMessagePairs(
    conversationId: number,
    pairLimit: number,
  ): Promise<Array<{ user: string; ai: string }>> {
    const messages = await this.progressRepo
      .createQueryBuilder('progress')
      .where('progress.historyId = :historyId', { historyId: conversationId })
      .andWhere('progress.text IS NOT NULL')
      .orderBy('progress.sequence', 'DESC')
      .limit(pairLimit * 4)
      .getMany();

    const ordered = messages.slice().reverse();
    const pairs: Array<{ user: string; ai: string }> = [];
    let pendingUser: string | null = null;

    for (const msg of ordered) {
      const text = (msg.text ?? '').trim();
      if (!text) continue;
      if (msg.userType === FreetalkUserType.USER) {
        pendingUser = text;
        continue;
      }
      if (msg.userType === FreetalkUserType.AI && pendingUser) {
        pairs.push({ user: pendingUser, ai: text });
        pendingUser = null;
      }
    }

    if (pairs.length > pairLimit) {
      return pairs.slice(-pairLimit);
    }
    return pairs;
  }

  private async resolveUserTimezone(userId: string): Promise<string> {
    const defaultTz = process.env.DEFAULT_TIMEZONE || 'UTC';
    const profile = await this.profileRepo.findOne({ where: { userId } });
    const countryCode = profile?.countryCode?.trim().toUpperCase() || '';
    if (!countryCode) return defaultTz;

    const zones = moment.tz.zonesForCountry(countryCode);
    if (!zones || zones.length === 0) return defaultTz;
    return zones[0];
  }
}
