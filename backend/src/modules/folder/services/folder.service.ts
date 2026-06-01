import { EvaluationTypeEnum } from '@modules/evaluation/const/evaluation.const';
import { EvaluationHistory } from '@modules/evaluation/entities/evalution-history.entity';
import { LearningLevel } from '@modules/learning/entities/level.entity';
import { Profile } from '@modules/profile/entities/profile.entity';
import { Speak, TypeGoalSpeak, TypeSpeak } from '@modules/speaks/entities/speak.entity';
import { SpeakStep, SpeakStepContents } from '@modules/speaks/entities/step.entity';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Level } from 'src/common/enums/level.enum';
import { Repository } from 'typeorm';
import { CacheInvalidationService } from '../../../common/cache/cache-invalidation.service';
import { CacheKeyRegistry } from '../../../common/cache/cache-key.registry';
import { CacheTtlRegistry } from '../../../common/cache/cache-ttl.registry';
import { CacheService } from '../../../common/cache/cache.service';
import { FolderItemType } from '../../../common/enums/folder-item-type.enum';
import { PaymentStatus } from '../../../common/enums/payment-status.enum';
import { buildPagination } from '../../../common/utils/pagination.util';
import {
  inferFolderItemType,
  normalizeSentence,
  normalizeWord,
} from '../../analysis/utils/english-validation';
import { User } from '../../user/entities/user.entity';
import { FOLDER_MESSAGE } from '../const/folder.const';
import { AddFolderItemDto, AddFolderItemEntryDto } from '../dtos/add-folder-item.dto';
import { CreateFolderDto } from '../dtos/create-folder.dto';
import { QueryFolderDto } from '../dtos/query-folder.dto';
import { UpdateFolderDto } from '../dtos/update-folder.dto';
import { ICON_UNICODE } from 'src/common/base/enum/icon-unicode.base.enum';

@Injectable()
export class FolderService {
  constructor(
    @InjectRepository(Speak) private readonly speakRepo: Repository<Speak>,
    @InjectRepository(SpeakStepContents)
    private readonly speakStepContentRepo: Repository<SpeakStepContents>,
    @InjectRepository(EvaluationHistory)
    private readonly evaluationHistoryRepo: Repository<EvaluationHistory>,
    @InjectRepository(LearningLevel) private readonly levelRepo: Repository<LearningLevel>,
    @InjectRepository(Profile) private readonly profileRepo: Repository<Profile>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly cacheService: CacheService,
    private readonly cacheInvalidation: CacheInvalidationService,
  ) {}

  async create(payload: CreateFolderDto) {
    const user = await this.userRepo.findOne({ where: { id: payload.userId } });
    if (!user) {
      throw new BadRequestException('User not found');
    }
    const trimmedName = payload.name.trim();
    const existing = await this.speakRepo
      .createQueryBuilder('speak')
      .where('speak.userId = :userId', { userId: payload.userId })
      .andWhere('speak.typeLearning = :type', { type: TypeSpeak.FOLDER })
      .andWhere('LOWER(speak.title) = LOWER(:name)', { name: trimmedName })
      .getOne();
    if (existing) {
      return {
        success: false,
        message: FOLDER_MESSAGE.NAME_EXISTS,
        data: existing,
      };
    }

    const level = await this.getOrCreateDefaultLevel(payload.userId);
    const icon = ICON_UNICODE[Math.floor(Math.random() * ICON_UNICODE.length)];
    const maxOrderSpeak = await this.speakRepo
      .createQueryBuilder('speak')
      .where('speak.userId = :userId', { userId: payload.userId })
      .andWhere('speak.typeLearning = :type', { type: TypeSpeak.FOLDER })
      .orderBy('speak.order', 'DESC')
      .getOne();

    const nextOrder = maxOrderSpeak ? maxOrderSpeak.order + 1 : 1;

    const speak = this.speakRepo.create({
      title: trimmedName,
      description: trimmedName,
      typeLearning: TypeSpeak.FOLDER,
      typeGoal: TypeGoalSpeak.My_Vocab,
      typeLevel: null,
      levelId: level.id,
      duration: '',
      thumbnail: '',
      order: nextOrder,
      userId: payload.userId,
      icon,
    });
    const data = await this.speakRepo.save(speak);

    await this.cacheInvalidation.invalidateFolder(String(data.id), payload.userId);
    await this.cacheInvalidation.invalidateSpeakOverview(payload.userId, data.id ?? undefined);

    return {
      success: true,
      message: FOLDER_MESSAGE.CREATE_SUCCESS,
      data,
    };
  }

  async findAll(query: QueryFolderDto) {
    const cacheKey = CacheKeyRegistry.folderList(query);
    const data = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.folderList(),
      async () => {
        const qb = this.speakRepo.createQueryBuilder('speak');
        qb.andWhere('speak.typeLearning = :type', { type: TypeSpeak.FOLDER });
        if (query.userId) {
          qb.andWhere('speak.userId = :userId', { userId: query.userId });
        }
        if (query.search) {
          qb.andWhere('speak.title ILIKE :search', { search: `%${query.search}%` });
        }
        qb.orderBy('speak.order', 'ASC').addOrderBy('speak.updatedAt', 'DESC');
        return buildPagination(qb, query);
      },
    );

    return {
      success: true,
      message: FOLDER_MESSAGE.FETCH_SUCCESS,
      data: {
        items: data,
      },
    };
  }

  async findOne(id: string, userId?: string) {
    const cacheKey = CacheKeyRegistry.folderDetail(id);
    const folder = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.folderDetail(),
      async () => {
        const entity = await this.speakRepo.findOne({
          where: userId
            ? { id: Number(id), userId, typeLearning: TypeSpeak.FOLDER }
            : { id: Number(id), typeLearning: TypeSpeak.FOLDER },
        });
        if (!entity) {
          throw new NotFoundException(FOLDER_MESSAGE.NOT_FOUND);
        }
        return entity;
      },
    );

    return {
      success: true,
      message: FOLDER_MESSAGE.FETCH_SUCCESS,
      data: folder,
    };
  }

  async update(id: string, payload: UpdateFolderDto) {
    const folder = await this.speakRepo.findOne({
      where: { id: Number(id), typeLearning: TypeSpeak.FOLDER },
    });
    if (!folder) {
      throw new NotFoundException(FOLDER_MESSAGE.NOT_FOUND);
    }

    if (payload.name !== undefined) {
      folder.title = payload.name.trim();
      folder.description = payload.name.trim();
    }

    const data = await this.speakRepo.save(folder);
    await this.cacheInvalidation.invalidateFolder(id, folder.userId ?? '');
    await this.cacheInvalidation.invalidateSpeakOverview(folder.userId ?? '', Number(id));

    return {
      success: true,
      message: FOLDER_MESSAGE.UPDATE_SUCCESS,
      data,
    };
  }

  async remove(id: string) {
    const folder = await this.speakRepo.findOne({
      where: { id: Number(id), typeLearning: TypeSpeak.FOLDER },
    });
    if (!folder) {
      throw new NotFoundException(FOLDER_MESSAGE.NOT_FOUND);
    }

    await this.speakRepo.remove(folder);
    await this.cacheInvalidation.invalidateFolder(id, folder.userId ?? '');
    await this.cacheInvalidation.invalidateSpeakOverview(folder.userId ?? '', Number(id));

    return {
      success: true,
      message: FOLDER_MESSAGE.DELETE_SUCCESS,
      data: { id },
    };
  }

  async addItem(folderId: string, userId: string, payload: AddFolderItemDto) {
    const folder = await this.findOne(folderId, userId);
    if (!folder.data) {
      throw new NotFoundException(FOLDER_MESSAGE.NOT_FOUND);
    }
    if (payload.items && payload.items.length > 0) {
      return this.addItemsBatch(folderId, userId, payload.items);
    }
    if (!payload.text) {
      throw new BadRequestException('text is required');
    }
    return this.addItemsBatch(folderId, userId, [
      {
        text: payload.text,
        type: payload.type,
      },
    ]);
  }

  async removeItem(folderId: number, userId: string, itemId: number) {
    if (!Number.isInteger(folderId) || !Number.isInteger(itemId)) {
      throw new BadRequestException('Invalid folderId or itemId');
    }

    const result = await this.speakRepo.manager.transaction(async (manager) => {
      const speakRepo = manager.getRepository(Speak);
      const speakStepRepo = manager.getRepository(SpeakStep);
      const speakStepContentRepo = manager.getRepository(SpeakStepContents);

      const folder = await speakRepo.findOne({
        where: {
          id: folderId,
          userId,
          typeLearning: TypeSpeak.FOLDER,
        },
        select: {
          id: true,
          userId: true,
          words: true,
          sentences: true,
        },
      });

      if (!folder) {
        throw new NotFoundException(FOLDER_MESSAGE.NOT_FOUND);
      }

      /**
       * Đổi tên relation nếu entity của mày khác:
       * content.step
       * step.speak
       */
      const item = await speakStepContentRepo
        .createQueryBuilder('content')
        .innerJoinAndSelect('content.step', 'step')
        .innerJoin('step.speak', 'speak')
        .where('content.id = :itemId', { itemId: itemId })
        .andWhere('speak.id = :folderId', { folderId: folderId })
        .andWhere('speak.userId = :userId', { userId })
        .andWhere('speak.typeLearning = :typeLearning', {
          typeLearning: TypeSpeak.FOLDER,
        })
        .getOne();

      if (!item) {
        throw new NotFoundException(FOLDER_MESSAGE.NOT_FOUND);
      }

      const stepId = item.step?.id;

      await speakStepContentRepo.delete({ id: itemId });

      /**
       * Nếu step không còn content nào nữa thì xóa luôn step rỗng.
       */
      if (stepId) {
        const remainingInStep = await speakStepContentRepo.count({
          where: {
            step: {
              id: stepId,
            },
          },
        });

        if (remainingInStep === 0) {
          await speakStepRepo.delete({ id: stepId });
        }
      }

      /**
       * Re-count lại toàn bộ folder cho chắc.
       * Nếu content entity của mày có field type WORD/SENTENCE thì dùng type.
       * Nếu không có thì infer từ text.
       */
      const remainingItems = await speakStepContentRepo
        .createQueryBuilder('content')
        .innerJoin('content.step', 'step')
        .innerJoin('step.speak', 'speak')
        .where('speak.id = :folderId', { folderId: folderId })
        .andWhere('speak.userId = :userId', { userId })
        .andWhere('speak.typeLearning = :typeLearning', {
          typeLearning: TypeSpeak.FOLDER,
        })
        .getMany();

      let words = 0;
      let sentences = 0;

      for (const content of remainingItems) {
        const text = content.content ?? '';

        const type = inferFolderItemType(text);

        if (type === FolderItemType.WORD) {
          words += 1;
        } else {
          sentences += 1;
        }
      }

      await speakRepo.update(
        { id: folderId },
        {
          words,
          sentences,
          updatedAt: new Date(),
        },
      );

      return {
        id: folder.id,
        words,
        sentences,
        deletedItemId: itemId,
      };
    });

    await this.cacheInvalidation.invalidateFolder(result.id.toString(), userId);
    await this.cacheInvalidation.invalidateSpeakOverview(userId ?? '', folderId);
    return {
      message: FOLDER_MESSAGE.DELETE_SUCCESS,
      data: result,
    };
  }

  async listItems(folderId: string, query: { userId?: string }) {
    const cacheKey = CacheKeyRegistry.folderItems(folderId, query);
    const data = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.folderItems(),
      async () => {
        const speak = await this.speakRepo.findOne({
          where: query.userId
            ? { id: Number(folderId), userId: query.userId, typeLearning: TypeSpeak.FOLDER }
            : { id: Number(folderId), typeLearning: TypeSpeak.FOLDER },
        });
        if (!speak) {
          throw new NotFoundException(FOLDER_MESSAGE.NOT_FOUND);
        }

        const items = await this.speakStepContentRepo
          .createQueryBuilder('content')
          .innerJoin(SpeakStep, 'step', 'step.id = content.stepId')
          .where('step.speakId = :speakId', { speakId: speak.id })
          .orderBy('content.id', 'DESC')
          .getMany();

        if (items.length > 0) {
          await this.cacheService.setMany(
            items.map((item) => {
              const type = inferFolderItemType(item.content);
              const normalized =
                type === FolderItemType.WORD
                  ? normalizeWord(item.content)
                  : normalizeSentence(item.content);
              return {
                key: CacheKeyRegistry.folderItemDedupe(folderId, type, normalized),
                value: true,
                ttlSeconds: CacheTtlRegistry.folderItemDedupe(),
              };
            }),
          );
        }
        return items;
      },
    );

    let historiesByWordId: Record<string, EvaluationHistory[]> | undefined;
    if (query.userId) {
      const histories = await this.evaluationHistoryRepo.find({
        where: {
          userId: query.userId,
          lessonId: Number(folderId),
          evaluationType: EvaluationTypeEnum.SPEAK,
        },
      });
      historiesByWordId = histories.reduce<Record<string, EvaluationHistory[]>>((acc, history) => {
        if (history.wordId === null || history.wordId === undefined) return acc;
        const key = String(history.wordId);
        if (!acc[key]) acc[key] = [];
        acc[key].push(history);
        return acc;
      }, {});
    }

    const itemsWithHistory = data.map((item) => {
      const type = inferFolderItemType(item.content);
      return {
        id: item.id,
        text: item.content,
        type,
        meaning: null,
        evaluationHistories: historiesByWordId?.[String(item.id)] ?? [],
      };
    });

    return {
      success: true,
      message: FOLDER_MESSAGE.FETCH_SUCCESS,
      data: {
        items: itemsWithHistory,
      },
    };
  }

  async addItemsBatch(folderId: string, userId: string, items: AddFolderItemEntryDto[]) {
    const folder = await this.speakRepo.findOne({
      where: { id: Number(folderId), userId, typeLearning: TypeSpeak.FOLDER },
    });
    if (!folder) {
      throw new NotFoundException(FOLDER_MESSAGE.NOT_FOUND);
    }

    const user = await this.userRepo.findOne({
      where: { id: userId },
      select: ['id', 'paymentStatus'],
    });

    if (!user) {
      throw new BadRequestException('User not found');
    }

    if (user.paymentStatus === PaymentStatus.FREE) {
      const folderTotals = await this.speakRepo
        .createQueryBuilder('speak')
        .select('COALESCE(SUM(speak.words), 0)', 'totalWords')
        .addSelect('COALESCE(SUM(speak.sentences), 0)', 'totalSentences')
        .where('speak.userId = :userId', { userId })
        .andWhere('speak.typeLearning = :type', { type: TypeSpeak.FOLDER })
        .getRawOne<{ totalWords: string; totalSentences: string }>();

      const totalWords = Number(folderTotals?.totalWords ?? 0);
      const totalSentences = Number(folderTotals?.totalSentences ?? 0);
      const currentTotalItems = totalWords + totalSentences;

      if (currentTotalItems + items.length > 20) {
        throw new BadRequestException(FOLDER_MESSAGE.FREE_LIMIT_REACHED);
      }
    }

    const normalized: Array<{
      type: FolderItemType;
      originalText: string;
      normalizedText: string;
      meaning?: string;
      example?: string;
      ipa?: string;
    }> = [];

    for (const item of items) {
      const text = (item.text ?? '').trim();
      if (!text) {
        throw new BadRequestException('text is required');
      }
      const type = item.type ?? inferFolderItemType(text);
      if (type === FolderItemType.WORD) {
        normalized.push({
          type,
          originalText: text,
          normalizedText: normalizeWord(text),
          meaning: item.meaning,
          example: item.example,
          ipa: item.ipa,
        });
      } else {
        normalized.push({
          type,
          originalText: text,
          normalizedText: normalizeSentence(text),
          meaning: item.meaning,
          example: item.example,
          ipa: item.ipa,
        });
      }
    }

    // const uniqueMap = new Map<string, (typeof normalized)[0]>();
    // for (const n of normalized) {
    //   const key = `${n.type}:${n.normalizedText}`;
    //   if (!uniqueMap.has(key)) {
    //     uniqueMap.set(key, n);
    //   }
    // }
    // const uniqueNormalized = Array.from(uniqueMap.values());
    // if (uniqueNormalized.length === 0) {
    //   return { success: true, message: FOLDER_MESSAGE.ITEM_ADDED, data: [] };
    // }

    const dedupeEntries = normalized.map((n) => ({
      key: CacheKeyRegistry.folderItemDedupe(folderId, n.type, n.normalizedText),
      keyId: `${n.type}:${n.normalizedText}`,
      item: n,
    }));
    const cachedHits = await this.cacheService.getMany<boolean>(dedupeEntries.map((e) => e.key));
    const cachedSet = new Set<string>();
    cachedHits.forEach((hit, idx) => {
      if (hit) {
        cachedSet.add(dedupeEntries[idx].keyId);
      }
    });

    // const toCheck = uniqueNormalized.filter((n) => !cachedSet.has(`${n.type}:${n.normalizedText}`));
    // if (toCheck.length === 0) {
    //   return { success: true, message: FOLDER_MESSAGE.ITEM_ADDED, data: [] };
    // }

    // const existingContents = await this.speakStepContentRepo
    //   .createQueryBuilder('content')
    //   .innerJoin(SpeakStep, 'step', 'step.id = content.stepId')
    //   .where('step.speakId = :speakId', { speakId: Number(folderId) })
    //   .getMany();
    // const existingSet = new Set(
    //   existingContents.map((c) => {
    //     const t = inferFolderItemType(c.content);
    //     const n =
    //       t === FolderItemType.WORD ? normalizeWord(c.content) : normalizeSentence(c.content);
    //     return `${t}:${n}`;
    //   }),
    // );

    // const toInsert = normalized.filter((n) => !existingSet.has(`${n.type}:${n.normalizedText}`));
    // if (toInsert.length === 0) {
    //   return { success: true, message: FOLDER_MESSAGE.ITEM_ADDED, data: [] };
    // }

    const insertedIds: string[] = [];
    let wordsInserted = 0;
    let sentencesInserted = 0;
    await this.speakRepo.manager.transaction(async (manager) => {
      const existingSteps = await manager
        .getRepository(SpeakStep)
        .count({ where: { speakId: Number(folderId) } });
      let order = existingSteps;

      const steps = normalized.map((i) => {
        order += 1;
        return manager.getRepository(SpeakStep).create({
          speakId: Number(folderId),
          order,
          example: i.example ?? i.originalText,
        });
      });

      const savedSteps = steps.length > 0 ? await manager.getRepository(SpeakStep).save(steps) : [];
      const contents = savedSteps.map((step, idx) =>
        manager.getRepository(SpeakStepContents).create({
          stepId: step.id,
          language: 'en',
          content: normalized[idx].originalText,
          meaning: normalized[idx].meaning ?? null,
        }),
      );

      if (contents.length > 0) {
        const savedContents = await manager.getRepository(SpeakStepContents).save(contents);
        insertedIds.push(...savedContents.map((c) => String(c.id)));
      }

      wordsInserted = normalized.filter((i) => i.type === FolderItemType.WORD).length;
      sentencesInserted = normalized.filter((i) => i.type === FolderItemType.SENTENCE).length;

      if (wordsInserted > 0 || sentencesInserted > 0) {
        await manager
          .getRepository(Speak)
          .createQueryBuilder()
          .update(Speak)
          .set({
            words: () => `words + ${wordsInserted}`,
            sentences: () => `sentences + ${sentencesInserted}`,
          })
          .where('id = :id', { id: Number(folderId) })
          .execute();
      }
    });

    await this.cacheInvalidation.invalidateFolder(folderId, userId);
    await this.cacheInvalidation.invalidateSpeakOverview(userId, Number(folderId));

    await this.cacheService.setMany(
      normalized.map((i) => ({
        key: CacheKeyRegistry.folderItemDedupe(folderId, i.type, i.normalizedText),
        value: true,
        ttlSeconds: CacheTtlRegistry.folderItemDedupe(),
      })),
    );

    const inserted =
      insertedIds.length > 0
        ? await this.speakStepContentRepo
            .createQueryBuilder('content')
            .where('content.id IN (:...ids)', { ids: insertedIds })
            .getMany()
        : [];

    return {
      success: true,
      message: FOLDER_MESSAGE.ITEM_ADDED,
      data: inserted.map((i) => ({
        id: i.id,
        text: i.content,
        type: inferFolderItemType(i.content),
        meaning: i.meaning ?? null,
      })),
    };
  }

  private async getOrCreateDefaultLevel(userId: string) {
    const profile = await this.profileRepo.findOne({ where: { userId } });
    const name = String(profile?.level ?? Level.A1);
    let level = await this.levelRepo.findOne({ where: { name } });
    if (!level) {
      level = await this.levelRepo.save(this.levelRepo.create({ name, description: '' }));
    }
    return level;
  }

  async createDefaultFolders(userId: string) {
    const level = await this.getOrCreateDefaultLevel(userId);
    const defaultFolders = [
      { name: 'Learning Path', order: 1 },
      { name: 'Roleplay', order: 2 },
      { name: 'Freetalk', order: 3 },
    ];

    for (const folder of defaultFolders) {
      const existing = await this.speakRepo.findOne({
        where: {
          userId,
          typeLearning: TypeSpeak.FOLDER,
          title: folder.name,
        },
      });

      if (!existing) {
        const icon = ICON_UNICODE[Math.floor(Math.random() * ICON_UNICODE.length)];
        const speak = this.speakRepo.create({
          title: folder.name,
          description: folder.name,
          typeLearning: TypeSpeak.FOLDER,
          typeGoal: TypeGoalSpeak.My_Vocab,
          typeLevel: null,
          levelId: level.id,
          duration: '',
          thumbnail: '',
          order: folder.order,
          userId,
          icon,
        });
        await this.speakRepo.save(speak);
      }
    }

    // Invalidate caches if any folders were created
    await this.cacheInvalidation.invalidateFolder('*', userId);
    await this.cacheInvalidation.invalidateSpeakOverview(userId, undefined);
  }
}
