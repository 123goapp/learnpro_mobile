import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { OpenAIService } from '@modules/openai/services/openai.service';
import { BadRequestException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';
import { CacheKeyRegistry } from 'src/common/cache/cache-key.registry';
import { CacheTtlRegistry } from 'src/common/cache/cache-ttl.registry';
import { CacheService } from 'src/common/cache/cache.service';
import { RedisCronService } from 'src/redis-cron/redis-cron.service';
import { Repository } from 'typeorm';
import { FREETALK_MESSAGE, FreetalkUserType } from '../const/freetalk.const';
import { QueryFreetalkMessageDto } from '../dtos/query-freetalk-message.dto';
import { FreetalkHistory } from '../entities/freetalk-history.entity';
import { ProgressFreetalk } from '../entities/progress-freetalk.entity';
import {
  ConversationRoleEnum,
  IConversationSavedToRedis,
} from '../interfaces/conversation.interface';
import { FreetalkService } from './freetalk.service';
import { API_MESSAGE } from 'src/common/constants/api-message.constant';

@Injectable()
export class ConversationService {
  constructor(
    private readonly logger: WinstonLoggerService,
    @InjectRepository(ProgressFreetalk)
    private readonly conversationRepository: Repository<ProgressFreetalk>,
    private readonly redisCronService: RedisCronService,
    private readonly freetalkService: FreetalkService,
    private readonly cacheService: CacheService,
    @InjectRepository(FreetalkHistory)
    private readonly historyRepo: Repository<FreetalkHistory>,
    private readonly openaiService: OpenAIService,
    private readonly cacheInvalidation: CacheInvalidationService,
  ) {}
  async getHistoriesFreetalk(userId: string, freetalkId: number, amount?: number | 200) {
    const keyHistories = `chat_history:${userId}:${freetalkId}`;
    return await this.redisCronService.getListCache(keyHistories, amount);
  }

  @Cron('0 0 * * * *') // chạy mỗi phút ở giây thứ 0
  async handleSyncFreetalkHistoriesCron() {
    const globalLockKey = 'lock:cron:sync_freetalk_histories';

    const locked = await this.redisCronService.acquireLock(globalLockKey, 55_000);

    if (!locked) {
      this.logger.log('[FreetalkCron] Another cron is running, skip');
      return;
    }

    try {
      await this.redisCronService.scanAndProcess(
        'chat_history:*:*',
        async (keys) => {
          for (const key of keys) {
            await this.syncOneChatHistoryKeyToDb(key);
          }
        },
        100,
      );
    } catch (error) {
      this.logger.error(
        `[FreetalkCron] Failed to sync freetalk histories: ${error.toString()}`,
        error.toString(),
      );
    } finally {
      await this.redisCronService.releaseLock(globalLockKey);
    }
  }

  async savedConversationToRedis(userId: number, conversations: IConversationSavedToRedis[]) {
    try {
      if (!conversations.length) return;

      await this.conversationRepository.manager.transaction(async (manager) => {
        /**
         * Lock theo từng user để tránh 2 cron cùng lấy MAX(messageSeq)
         * rồi cùng insert trùng sequence.
         *
         * Chỉ dùng được nếu DB là PostgreSQL.
         */
        await manager.query(`SELECT pg_advisory_xact_lock($1)`, [userId]);

        const rawMax = await manager
          .createQueryBuilder(ProgressFreetalk, 'conversation')
          .select('COALESCE(MAX(conversation.messageSeq), 0)', 'max')
          .where('conversation.userId = :userId', { userId })
          .getRawOne<{ max: string }>();

        const currentMaxSeq = Number(rawMax?.max ?? 0);

        /**
         * Quan trọng:
         * Không sort lại ở đây nếu Redis list đã đúng thứ tự.
         * Dùng index của rawData để giữ đúng vị trí message.
         */
        const entities = conversations.map((item, index) => ({
          ai: item.role === ConversationRoleEnum.ASSISTANT ? item.content : null,
          client: item.role === ConversationRoleEnum.USER ? [item.content] : null,
          userId,
          createdAt: new Date(item.timestamp),
          messageSeq: currentMaxSeq + index + 1,
        }));

        await manager
          .createQueryBuilder()
          .insert()
          .into(ProgressFreetalk)
          .values(entities)
          .execute();
      });
    } catch (error) {
      this.logger.log(`Error: ${error}`);
      throw new InternalServerErrorException(`Failed to save conversation to DB`);
    }
  }

  async syncOneChatHistoryKeyToDb(key: string): Promise<void> {
    const parsed = this.redisCronService.parseChatHistoryKey(key);

    if (!parsed) {
      return;
    }

    const { userId, freetalkHistoryId } = parsed;

    const lockKey = `lock:${key}`;
    const checkpointKey = `chat_history_checkpoint:${userId}:${freetalkHistoryId}`;

    const locked = await this.redisCronService.acquireLock(lockKey, 30000);

    if (!locked) {
      return;
    }

    try {
      const history = await this.freetalkService.findOrCreateFreetalkHistory(
        userId,
        freetalkHistoryId,
      );

      if (!history) {
        this.logger.warn(
          `[FreetalkCron] History not found. key=${key}, userId=${userId}, historyId=${freetalkHistoryId}`,
        );
        return;
      }

      const totalLength = await this.redisCronService.getListLength(key);

      if (totalLength <= 0) {
        return;
      }

      const checkpointRaw = await this.redisCronService.getRaw(checkpointKey);
      const checkpoint = Number(checkpointRaw ?? 0);

      /**
       * Safety:
       * Nếu checkpoint bị mất nhưng DB đã có data,
       * dùng max(sequence) trong DB để không insert lại từ đầu.
       */
      const rawMax = await this.conversationRepository
        .createQueryBuilder('progress')
        .select('COALESCE(MAX(progress.sequence), 0)', 'max')
        .where('progress.historyId = :historyId', { historyId: history.id })
        .getRawOne<{ max: string }>();

      const dbMaxSequence = Number(rawMax?.max ?? 0);

      const processedLength = Math.max(checkpoint, dbMaxSequence);

      if (processedLength >= totalLength) {
        await this.redisCronService.setRaw(checkpointKey, String(totalLength));
        return;
      }

      const conversations = await this.redisCronService.getListRange<IConversationSavedToRedis>(
        key,
        processedLength,
        totalLength - 1,
      );

      if (!conversations.length) {
        await this.redisCronService.setRaw(checkpointKey, String(totalLength));
        return;
      }

      await this.savedConversationToDb(history.id, conversations, processedLength);

      /**
       * Chỉ update checkpoint sau khi DB save thành công.
       */
      await this.redisCronService.setRaw(checkpointKey, String(totalLength));
    } catch (error: unknown) {
      this.logger.error(
        `[FreetalkCron] Failed to sync key=${key}: ${error.toString()}`,
        error.toString(),
      );
    } finally {
      await this.redisCronService.releaseLock(lockKey);
    }
  }

  async savedConversationToDb(
    historyId: number,
    conversations: IConversationSavedToRedis[],
    baseSequence: number,
  ): Promise<void> {
    if (!conversations?.length) {
      return;
    }

    await this.conversationRepository.manager.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1)::bigint)`, [
        `progress_freetalk:${historyId}`,
      ]);

      const validConversations = conversations.filter((item) => {
        return item?.content?.trim();
      });

      if (!validConversations.length) {
        return;
      }

      const entities = validConversations.map((item, index) => {
        const createdAt = item.timestamp ? new Date(item.timestamp) : new Date();

        return {
          historyId,
          userType: this.mapConversationRoleToFreetalkUserType(item.role),
          text: item.content,
          sequence: baseSequence + index + 1,
          createdAt,
          updatedAt: createdAt,
        };
      });

      await manager
        .createQueryBuilder()
        .insert()
        .into(ProgressFreetalk)
        .values(entities)
        .orIgnore()
        .execute();

      const lastMessageAt = entities[entities.length - 1]?.createdAt;

      if (lastMessageAt) {
        await manager.update(FreetalkHistory, { id: historyId }, { lastMessageAt });
      }
    });
  }

  private mapConversationRoleToFreetalkUserType(
    role: ConversationRoleEnum | string,
  ): FreetalkUserType {
    if (role === ConversationRoleEnum.USER || role === 'user') {
      return FreetalkUserType.USER;
    }

    if (role === ConversationRoleEnum.ASSISTANT || role === 'assistant') {
      return FreetalkUserType.AI;
    }

    throw new BadRequestException(`Invalid conversation role: ${role}`);
  }

  async getMessages(conversationId: number, query: QueryFreetalkMessageDto) {
    const histories = await this.getHistoriesFreetalk(query.userId, conversationId, query.limit);

    if (histories.length > 0) {
      return histories.map((item, index) => ({
        historyId: conversationId,
        userType: this.mapRedisRoleToFreetalkUserType(item.role),
        text: item.content,
        sequence: index + 1,
        createdAt: item.timestamp ? new Date(item.timestamp) : null,
      }));
    }

    // FALLBACK — agent-driven Freetalk conversations are persisted DIRECTLY
    // to the Postgres `progress_freetalk` table by the Python LiveKit worker
    // (`addMessage`), which bypasses Redis entirely. So `chat_history:*` is
    // empty for them and the Redis read above returns []. Without this
    // fallback, re-entering an agent conversation shows an EMPTY message list
    // on iOS even though the AI still "welcomes back" (agent-context reads
    // Postgres directly). Read the turns straight from Postgres so the FE
    // history matches what the agent remembers. Mirrors summarizeInitial()'s
    // source-OR. We fetch the LAST `limit` rows (sequence DESC) then re-sort
    // ASC to match the Redis "most-recent N" semantics + chronological order.
    const dbRowsDesc = await this.conversationRepository
      .createQueryBuilder('p')
      .where('p.historyId = :id', { id: conversationId })
      .andWhere(`coalesce(trim(p.text), '') <> ''`)
      .orderBy('p.sequence', 'DESC')
      .limit(query.limit ?? 200)
      .getMany();

    return dbRowsDesc
      .slice()
      .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))
      .map((r) => ({
        historyId: conversationId,
        userType: r.userType,
        text: r.text,
        sequence: r.sequence,
        createdAt: r.createdAt ?? null,
      }));
  }

  private mapRedisRoleToFreetalkUserType(role: string): FreetalkUserType {
    if (role === 'user') {
      return FreetalkUserType.USER;
    }

    if (role === 'system') {
      return FreetalkUserType.AI;
    }

    if (role === 'user') {
      return FreetalkUserType.USER;
    }

    if (role === 'assistant') {
      return FreetalkUserType.AI;
    }

    throw new BadRequestException(`Invalid freetalk history role: ${role}`);
  }

  /**
   * Expand ISO-639 codes to full English language names so the LLM
   * prompt reads naturally ("Write in Vietnamese") vs the short code
   * ("Write in vi") which sometimes confuses smaller models.
   */
  private normalizeNativeLanguage(raw: string | null | undefined): string {
    const v = (raw ?? '').trim();
    if (!v) return 'English';
    const lower = v.toLowerCase();
    const map: Record<string, string> = {
      vi: 'Vietnamese',
      'vi-vn': 'Vietnamese',
      vie: 'Vietnamese',
      en: 'English',
      'en-us': 'English',
      'en-gb': 'English',
      eng: 'English',
      ja: 'Japanese',
      ko: 'Korean',
      zh: 'Chinese',
      'zh-cn': 'Chinese',
      'zh-tw': 'Chinese',
      th: 'Thai',
      id: 'Indonesian',
      es: 'Spanish',
      fr: 'French',
      de: 'German',
      pt: 'Portuguese',
      ru: 'Russian',
    };
    if (map[lower]) return map[lower];
    // Already-spelled-out names ("Vietnamese", "Tiếng Việt", ...): pass through
    // capitalized — LLM tolerates either form.
    return v;
  }

  async summarizeInitial(
    conversationId: number,
    userId: string,
    options?: { force?: boolean },
  ) {
    const force = options?.force === true;
    // When `force=true` we bypass the cache so the LLM ALWAYS regenerates
    // a fresh name from the current message window. Used by the
    // Freetalk agent after the 3rd user turn to replace the
    // "Trò chuyện HH:mm" placeholder name with a topic-based one.
    const compute = async () => {
      const history = await this.freetalkService.getHistoryOrFail(conversationId);

      // Early-return only on the user-edited path. The token endpoint
      // seeds `name = "Trò chuyện HH:mm DD/MM"` but leaves `icon`
      // null — so the natural guard (both populated) bypasses for
      // first-time agent triggers. When the agent calls with
      // `force=true`, we ALWAYS regenerate regardless of current name.
      if (!force && history.name && history.icon) {
        return { conversationId, name: history.name, icon: history.icon };
      }

      // CRITICAL — `getMessages()` above reads from REDIS
      // (`chat_history:userId:convId`), which is populated by a cron
      // job that copies user-facing iOS Talk traffic. The Freetalk
      // agent (Python LiveKit worker) persists turns DIRECTLY to the
      // Postgres `progress_freetalk` table via `addMessage`, bypassing
      // Redis entirely. So Redis is empty for any agent-driven
      // conversation → meaningful=[] → 400 "Not enough messages".
      //
      // Read straight from Postgres so the agent's turns count. We
      // OR the two sources for backward-compat in case some caller
      // still expects the Redis path.
      const dbRows = await this.conversationRepository
        .createQueryBuilder('p')
        .where('p.historyId = :id', { id: conversationId })
        .andWhere(`coalesce(trim(p.text), '') <> ''`)
        .orderBy('p.sequence', 'ASC')
        .limit(20)
        .getMany();

      let meaningful: Array<{ userType?: FreetalkUserType; text?: string }> =
        dbRows.map((r) => ({ userType: r.userType, text: r.text }));

      if (meaningful.length === 0) {
        // Fallback to Redis path for legacy callers.
        const messages = await this.getMessages(conversationId, {
          userId,
          limit: 20,
        });
        meaningful = messages
          .filter((m) => (m.text ?? '').trim().length > 0)
          .map((m) => ({ userType: m.userType, text: m.text }));
      }

      if (meaningful.length === 0) {
        throw new BadRequestException(FREETALK_MESSAGE.SUMMARY_NOT_ENOUGH);
      }

      const sample = meaningful
        .slice(0, 12)
        .map((m) => `${m.userType ?? FreetalkUserType.USER}: ${m.text}`)
        .join('\n');

      // Resolve native language so the LLM titles in the user's
      // language. `vi` ISO code → "Vietnamese" so the prompt reads
      // naturally for the LLM (also handles the user fallback chain
      // profile.nativeLanguage → user.nativeLanguage → 'English').
      const rawLang = await this.freetalkService.resolveNativeLanguage(
        history.userId,
      );
      const nativeLanguage = this.normalizeNativeLanguage(rawLang);

      const prompt = this.freetalkService.buildInitialSummaryPrompt(
        sample,
        nativeLanguage,
      );
      const raw = await this.openaiService.callPrompt(prompt, {
        temperature: 0.2,
        max_completion_tokens: 120,
        response_format: { type: 'json_object' },
      });

      const parsed = this.freetalkService.parseSummaryResult(raw);
      // `force` path overwrites unconditionally. Non-force keeps any
      // pre-existing user-set name/icon (PATCH /name surface).
      const name = force
        ? parsed.name
        : (history.name ?? '').trim()
          ? history.name
          : parsed.name;
      const icon = force
        ? parsed.icon
        : (history.icon ?? '').trim()
          ? history.icon
          : parsed.icon;

      history.name = name;
      history.icon = icon;
      await this.historyRepo.save(history);
      await this.cacheInvalidation.invalidateFreetalk(history.userId, history.id, history.type);

      return { conversationId, name, icon };
    };

    const data = force
      ? await compute()
      : await this.cacheService.remember(
          CacheKeyRegistry.freetalkSummaryInitial(conversationId),
          CacheTtlRegistry.freetalkSummaryInitial(),
          compute,
        );

    return {
      success: true,
      message: FREETALK_MESSAGE.SUMMARY_SUCCESS,
      data,
    };
  }

  async getHintFromLastMessage(userId: string, conversationId: number) {
    if (!userId) {
      throw new BadRequestException('userId is required');
    }

    const histories = await this.getMessages(conversationId, { userId, limit: 20 });

    const lastMessage = histories
      .slice()
      .reverse()
      .find((item) => (item?.text ?? '').trim().length > 0);

    const nativeLanguage = await this.freetalkService.resolveNativeLanguage(userId);

    if (!lastMessage) {
      return {
        success: true,
        message: API_MESSAGE.FETCH_SUCCESS,
        data: {
          conversationId,
          hint: this.fallbackHint(nativeLanguage),
          lastMessage: null,
          nativeLanguage,
        },
      };
    }

    const prompt = this.buildHintPrompt(lastMessage.text, nativeLanguage);

    try {
      const hint = await this.openaiService.callPrompt(prompt, {
        temperature: 0.2,
        max_completion_tokens: 80,
      });

      return {
        success: true,
        message: API_MESSAGE.FETCH_SUCCESS,
        data: hint.trim(),
      };
    } catch (err) {
      this.logger.error(
        `[FreetalkHint] failed conversationId=${conversationId} userId=${userId} msg=${err instanceof Error ? err.message : String(err)}`,
        err instanceof Error ? (err.stack ?? err.message) : String(err),
      );

      return {
        success: true,
        message: API_MESSAGE.FETCH_SUCCESS,
        data: this.fallbackHint(nativeLanguage),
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
}
