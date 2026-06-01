import { OpenAIService } from '@modules/openai/services/openai.service';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { CacheInvalidationService } from '../../../common/cache/cache-invalidation.service';
import { CacheKeyRegistry } from '../../../common/cache/cache-key.registry';
import { CacheTtlRegistry } from '../../../common/cache/cache-ttl.registry';
import { CacheService } from '../../../common/cache/cache.service';
import { AnalysisType } from '../../../common/enums/analysis-type.enum';
import { FolderItemType } from '../../../common/enums/folder-item-type.enum';
import { buildPagination } from '../../../common/utils/pagination.util';
import { FolderItem } from '../../folder/entities/folder-item.entity';
import { Folder } from '../../folder/entities/folder.entity';
import { Profile } from '../../profile/entities/profile.entity';
import { User } from '../../user/entities/user.entity';
import { ANALYSIS_MESSAGE } from '../const/analysis.const';
import { AnalyzeSentenceDto } from '../dtos/analyze-sentence.dto';
import { AnalyzeWordDto } from '../dtos/analyze-word.dto';
import { AnalysisHistory } from '../entities/analysis-history.entity';
import {
  SentenceAnalysisItem,
  SentenceAnalysisResult,
  WordAnalysisResult,
} from '../interfaces/analysis.interface';
import {
  assertEnglishWord,
  inferFolderItemType,
  normalizeSentence,
  normalizeWord,
  splitSentences,
} from '../utils/english-validation';

@Injectable()
export class AnalysisService {
  constructor(
    @InjectRepository(AnalysisHistory)
    private readonly historyRepo: Repository<AnalysisHistory>,
    @InjectRepository(Folder)
    private readonly folderRepo: Repository<Folder>,
    @InjectRepository(FolderItem)
    private readonly folderItemRepo: Repository<FolderItem>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Profile)
    private readonly profileRepo: Repository<Profile>,
    private readonly cacheService: CacheService,
    private readonly cacheInvalidation: CacheInvalidationService,
    private readonly openaiService: OpenAIService,
  ) {}

  async analyzeSentence(payload: AnalyzeSentenceDto) {
    const text = payload.text;
    const nativeLanguage = await this.resolveNativeLanguage(payload.userId);
    const cacheKey = CacheKeyRegistry.analysisSentence(payload.userId, text, nativeLanguage);
    const cached = await this.cacheService.get<{
      items: SentenceAnalysisItem[];
      historyId: string;
    }>(cacheKey);
    if (cached) {
      return {
        success: true,
        message: ANALYSIS_MESSAGE.SENTENCE_SUCCESS,
        data: { source: 'cache', ...cached },
      };
    }

    const history = await this.historyRepo.findOne({
      where: {
        userId: payload.userId,
        analysisType: AnalysisType.SENTENCE,
        originalText: text,
        nativeLanguage,
      },
    });

    if (history) {
      const items = ((history.result as unknown as SentenceAnalysisResult | undefined)?.items ??
        []) as SentenceAnalysisItem[];
      const response = {
        items,
        historyId: history.id ?? '',
      };
      await this.cacheService.set(cacheKey, response, CacheTtlRegistry.analysisResult());
      return {
        success: true,
        message: ANALYSIS_MESSAGE.SENTENCE_SUCCESS,
        data: { source: 'history', ...response },
      };
    }

    const items = await this.performSentenceAnalysis(text, nativeLanguage);

    const saved = await this.historyRepo.save(
      this.historyRepo.create({
        userId: payload.userId,
        analysisType: AnalysisType.SENTENCE,
        originalText: text,
        nativeLanguage,
        result: { items } as unknown as Record<string, unknown>,
        folderId: null,
      } as AnalysisHistory),
    );

    const response = { items, historyId: (saved as AnalysisHistory).id ?? '' };
    await this.cacheService.set(cacheKey, response, CacheTtlRegistry.analysisResult());
    await this.cacheInvalidation.invalidateAnalysisHistory(payload.userId);

    return {
      success: true,
      message: ANALYSIS_MESSAGE.SENTENCE_SUCCESS,
      data: { source: 'fresh', ...response },
    };
  }

  async analyzeWord(payload: AnalyzeWordDto) {
    const text = payload.text;
    assertEnglishWord(text);
    const nativeLanguage = await this.resolveNativeLanguage(payload.userId);
    const cacheKey = CacheKeyRegistry.analysisWord(payload.userId, text, nativeLanguage);
    const cached = await this.cacheService.get<{
      result: WordAnalysisResult;
      historyId: string;
    }>(cacheKey);
    if (cached) {
      return {
        success: true,
        message: ANALYSIS_MESSAGE.WORD_SUCCESS,
        data: { source: 'cache', ...cached },
      };
    }

    const history = await this.historyRepo.findOne({
      where: {
        userId: payload.userId,
        analysisType: AnalysisType.WORD,
        originalText: text,
        nativeLanguage,
      },
    });

    if (history) {
      const result = history.result as unknown as WordAnalysisResult;
      const response = {
        result,
        historyId: history.id ?? '',
      };
      await this.cacheService.set(cacheKey, response, CacheTtlRegistry.analysisResult());
      return {
        success: true,
        message: ANALYSIS_MESSAGE.WORD_SUCCESS,
        data: { source: 'history', ...response },
      };
    }

    const result = await this.performWordAnalysis(text, nativeLanguage);

    const saved = await this.historyRepo.save(
      this.historyRepo.create({
        userId: payload.userId,
        analysisType: AnalysisType.WORD,
        originalText: text,
        nativeLanguage,
        result: result as unknown as Record<string, unknown>,
        folderId: null,
      } as AnalysisHistory),
    );

    const response = {
      result,
      historyId: (saved as AnalysisHistory).id ?? '',
    };
    await this.cacheService.set(cacheKey, response, CacheTtlRegistry.analysisResult());
    await this.cacheInvalidation.invalidateAnalysisHistory(payload.userId);

    return {
      success: true,
      message: ANALYSIS_MESSAGE.WORD_SUCCESS,
      data: { source: 'fresh', ...response },
    };
  }

  async analyzeByFolderAdd(userId: string, text: string, type?: FolderItemType) {
    const inferred = type ?? inferFolderItemType(text);
    if (inferred === FolderItemType.WORD) {
      return this.analyzeWord({ userId, text });
    }
    return this.analyzeSentence({ userId, text });
  }

  async getHistory(id: string) {
    const cacheKey = CacheKeyRegistry.analysisHistoryDetail(id);
    const history = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.analysisHistory(),
      async () => {
        const entity = await this.historyRepo.findOne({ where: { id } });
        if (!entity) {
          throw new NotFoundException(ANALYSIS_MESSAGE.HISTORY_NOT_FOUND);
        }
        return entity;
      },
    );

    return {
      success: true,
      message: 'FETCH_SUCCESS',
      data: history,
    };
  }

  async listHistory(query: {
    userId?: string;
    analysisType?: AnalysisType;
    originalText?: string;
    page?: number;
    limit?: number;
    sortBy?: string;
    sortOrder?: string;
  }) {
    const cacheKey = CacheKeyRegistry.analysisHistoryList(query);
    const data = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.analysisHistory(),
      async () => {
        const qb = this.historyRepo.createQueryBuilder('history');
        if (query.userId) {
          qb.andWhere('history.userId = :userId', { userId: query.userId });
        }
        if (query.analysisType) {
          qb.andWhere('history.analysisType = :analysisType', { analysisType: query.analysisType });
        }
        if (query.originalText) {
          qb.andWhere('history.originalText = :originalText', { originalText: query.originalText });
        }
        if (!query.sortBy) {
          query.sortBy = 'createdAt';
        }
        if (!query.sortOrder) {
          query.sortOrder = 'DESC';
        }
        return buildPagination(qb, query as any);
      },
    );

    return {
      success: true,
      message: 'FETCH_SUCCESS',
      data,
    };
  }

  private async resolveNativeLanguage(userId: string): Promise<string> {
    const [profile, user] = await Promise.all([
      this.profileRepo.findOne({ where: { userId } }),
      this.userRepo.findOne({ where: { id: userId } }),
    ]);
    return profile?.nativeLanguage ?? user?.nativeLanguage ?? 'English';
  }

  private async performSentenceAnalysis(
    text: string,
    nativeLanguage: string,
  ): Promise<SentenceAnalysisItem[]> {
    const trimmed = text.trim();
    const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
    const isShortTopic = wordCount <= 4;

    const prompt = isShortTopic
      ? `Generate 3 to 5 short English sentences related to the topic below.
Return JSON with shape: { "items": [ { "sentence": "...", "meaning": "..." } ] }.
Translate each meaning into "${nativeLanguage}".
Topic: ${trimmed}`
      : `Extract 3 to 5 clear English practice sentences from the text below.
Return JSON with shape: { "items": [ { "sentence": "...", "meaning": "..." } ] }.
Translate each meaning into "${nativeLanguage}".
Text:
${trimmed}`;

    const raw = await this.openaiService.callPrompt(prompt, {
      temperature: 0.2,
      max_completion_tokens: 300,
      response_format: { type: 'json_object' },
    });

    const parsed = this.safeJsonParse(raw);
    const items = Array.isArray(parsed?.items) ? parsed.items : [];
    if (items.length > 0) {
      const cleaned = items
        .map((item: SentenceAnalysisItem) => ({
          sentence: String(item.sentence ?? '').trim(),
          meaning: String(item.meaning ?? '').trim(),
        }))
        .filter((item) => item.sentence.length > 0 && item.meaning.length > 0);
      if (cleaned.length > 0) {
        return cleaned;
      }
    }

    const sentences = splitSentences(trimmed);
    if (sentences.length === 0) {
      return [];
    }
    // best-effort translation for fallback (still single call)
    const meanings = await this.translateSentences(sentences, nativeLanguage);
    return sentences
      .map((sentence, index) => ({
        sentence,
        meaning: meanings[index] ?? '',
      }))
      .filter((item) => item.meaning.length > 0);
  }

  private async translateSentences(sentences: string[], nativeLanguage: string) {
    const prompt = `Translate the following English sentences into "${nativeLanguage}".
Return JSON: { "items": [ { "meaning": "..." } ] } with the same order.
Sentences:
${sentences.map((s, i) => `${i + 1}. ${s}`).join('\n')}`;

    const raw = await this.openaiService.callPrompt(prompt, {
      temperature: 0.2,
      max_completion_tokens: 400,
      response_format: { type: 'json_object' },
    });
    const parsed = this.safeJsonParse(raw);
    const items = Array.isArray(parsed?.items) ? parsed.items : [];
    return items.map((item: { meaning?: string }) => String(item.meaning ?? '').trim());
  }

  private async performWordAnalysis(
    text: string,
    nativeLanguage: string,
  ): Promise<WordAnalysisResult> {
    const prompt = `Analyze the English word below and return JSON:
{
  "word": "string",
  "meaning": "string (translate to ${nativeLanguage})",
  "example": "string",
  "ipa": "string"
}
Word: ${text}`;

    const raw = await this.openaiService.callPrompt(prompt, {
      temperature: 0.2,
      max_completion_tokens: 300,
      response_format: { type: 'json_object' },
    });
    const parsed = this.safeJsonParse(raw);
    return {
      word: String(parsed.word ?? text).trim(),
      meaning: String(parsed.meaning ?? '').trim(),
      example: String(parsed.example ?? '').trim(),
      ipa: String(parsed.ipa ?? '').trim(),
    };
  }

  private async saveSentenceItems(
    userId: string,
    folderId: string,
    items: SentenceAnalysisItem[],
  ): Promise<string | null> {
    const folder = await this.folderRepo.findOne({ where: { id: folderId, userId } });
    if (!folder) {
      throw new NotFoundException('Folder not found');
    }

    const normalizedList = items.map((item) => normalizeSentence(item.sentence));
    const existing = await this.folderItemRepo.find({
      where: {
        folderId,
        type: FolderItemType.SENTENCE,
        normalizedText: In(normalizedList),
      },
    });
    const existingSet = new Set(existing.map((item) => item.normalizedText));
    const toInsert = items
      .filter((item) => !existingSet.has(normalizeSentence(item.sentence)))
      .map((item) =>
        this.folderItemRepo.create({
          folderId,
          userId,
          type: FolderItemType.SENTENCE,
          originalText: item.sentence,
          normalizedText: normalizeSentence(item.sentence),
          meaning: item.meaning,
        }),
      );

    if (toInsert.length === 0) {
      return folderId;
    }

    await this.folderRepo.manager.transaction(async (manager) => {
      await manager.getRepository(FolderItem).save(toInsert);
      folder.sentences += toInsert.length;
      await manager.getRepository(Folder).save(folder);
    });

    await this.cacheInvalidation.invalidateFolder(folderId, userId);
    return folderId;
  }

  private async saveWordItem(
    userId: string,
    folderId: string,
    originalText: string,
    result: WordAnalysisResult,
  ): Promise<string | null> {
    const folder = await this.folderRepo.findOne({ where: { id: folderId, userId } });
    if (!folder) {
      throw new NotFoundException('Folder not found');
    }

    const normalized = normalizeWord(originalText);
    const existing = await this.folderItemRepo.findOne({
      where: { folderId, type: FolderItemType.WORD, normalizedText: normalized },
    });
    if (existing) {
      return folderId;
    }

    const item = this.folderItemRepo.create({
      folderId,
      userId,
      type: FolderItemType.WORD,
      originalText,
      normalizedText: normalized,
      meaning: result.meaning,
      example: result.example,
      ipa: result.ipa,
    });

    await this.folderRepo.manager.transaction(async (manager) => {
      await manager.getRepository(FolderItem).save(item);
      folder.words += 1;
      await manager.getRepository(Folder).save(folder);
    });

    await this.cacheInvalidation.invalidateFolder(folderId, userId);
    return folderId;
  }

  private safeJsonParse(raw: string): any {
    try {
      return JSON.parse(raw);
    } catch (error) {
      const match = raw.match(/\{[\s\S]*\}/);
      if (!match) return {};
      try {
        return JSON.parse(match[0]);
      } catch {
        return {};
      }
    }
  }
}
