import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { API_MESSAGE } from 'src/common/constants/api-message.constant';
import { buildPagination } from 'src/common/utils/pagination.util';
import { DeepPartial, Repository } from 'typeorm';
import { EvaluationTypeEnum, LearningStepTypeEnum } from '../const/evaluation.const';
import { QueryEvaluationHistoryDto } from '../dtos/query-evaluation-history.dto';
import { LessonEvaluationSummary } from '../entities/lesson-evaluation-summary.entity';
import { UserEvaluationSummary } from '../entities/user-evaluation-summary.entity';
import { CacheService } from 'src/common/cache/cache.service';
import { CacheKeyRegistry } from 'src/common/cache/cache-key.registry';
import { CacheTtlRegistry } from 'src/common/cache/cache-ttl.registry';
import { EvaluationHistory } from '../entities/evalution-history.entity';
import { EvaluationHistoryFolder } from '../entities/evalution-history-folder.entity';

@Injectable()
export class EvaluationHistoryService {
  constructor(
    @InjectRepository(EvaluationHistory)
    private readonly historyRepository: Repository<EvaluationHistory>,
    @InjectRepository(LessonEvaluationSummary)
    private readonly summaryRepository: Repository<LessonEvaluationSummary>,
    @InjectRepository(UserEvaluationSummary)
    private readonly userSummaryRepository: Repository<UserEvaluationSummary>,
    @InjectRepository(EvaluationHistoryFolder)
    private readonly historyFolderRepository: Repository<EvaluationHistoryFolder>,
    private readonly cacheService: CacheService,
  ) {}

  async saveEvaluationHistory(history: EvaluationHistory): Promise<EvaluationHistory> {
    return this.historyRepository.save(history);
  }

  async saveEvaluationHistoryFolder(
    history: EvaluationHistoryFolder,
  ): Promise<EvaluationHistoryFolder> {
    return this.historyFolderRepository.save(history);
  }

  async findOneEvalutionHistory(userId: string, evaluationType: EvaluationTypeEnum) {
    return this.historyRepository.findOne({
      where: { userId, evaluationType },
      order: { createdAt: 'DESC' },
    });
  }

  buildHistory(fields: DeepPartial<EvaluationHistory>): EvaluationHistory {
    return this.historyRepository.create(fields);
  }

  buildHistoryFolder(fields: DeepPartial<EvaluationHistoryFolder>): EvaluationHistoryFolder {
    return this.historyFolderRepository.create(fields);
  }

  async listHistory(query: QueryEvaluationHistoryDto) {
    const cacheKey = CacheKeyRegistry.evaluationHistoryList(query);
    const data = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.evaluationHistory(),
      async () => {
        const qb = this.historyRepository.createQueryBuilder('history');

        if (query.userId) {
          qb.andWhere('history.userId = :userId', { userId: query.userId });
        }

        if (query.lessonId) {
          qb.andWhere('history.lessonId = :lessonId', { lessonId: query.lessonId });
        }

        if (query.evaluationType) {
          qb.andWhere('history.evaluationType = :evaluationType', {
            evaluationType: query.evaluationType,
          });
        }

        return buildPagination(qb, query);
      },
    );

    return {
      success: true,
      message: API_MESSAGE.FETCH_SUCCESS,
      data,
    };
  }

  async getHistoryDetail(id: string) {
    const cacheKey = CacheKeyRegistry.evaluationHistoryDetail(id);
    const entity = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.evaluationHistory(),
      async () => {
        const found = await this.historyRepository.findOne({ where: { id } });
        if (!found) {
          throw new NotFoundException('Evaluation history not found');
        }
        return found;
      },
    );

    return {
      success: true,
      message: API_MESSAGE.FETCH_SUCCESS,
      data: entity,
    };
  }

  async getLessonSummary(userId: string, lessonId: number) {
    const cacheKey = CacheKeyRegistry.evaluationLessonSummary(userId, lessonId);
    const summary = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.evaluationSummary(),
      async () =>
        await this.summaryRepository.findOne({
          where: { userId, lessonId },
          order: { updatedAt: 'DESC' },
        }),
    );

    return {
      success: true,
      message: API_MESSAGE.FETCH_SUCCESS,
      data: summary,
    };
  }

  async getLearningHistory(userId: string, lessonId: number) {
    return await this.historyRepository
      .createQueryBuilder('history')
      .where('history.userId = :userId', { userId })
      .andWhere('history.lessonId = :lessonId', { lessonId })
      .andWhere('history.evaluationType = :type', { type: EvaluationTypeEnum.LEARNING })
      .andWhere('history.stepType IN (:...steps)', {
        steps: [
          LearningStepTypeEnum.VOCABULARY,
          LearningStepTypeEnum.GRAMMAR,
          LearningStepTypeEnum.BLANK,
        ],
      })
      .orderBy('history.createdAt', 'DESC')
      .getMany();
  }

  async getOthersHistory(userId: string, lessonId: number) {
    return await this.historyRepository
      .createQueryBuilder('history')
      .where('history.userId = :userId', { userId })
      .andWhere('history.lessonId = :lessonId', { lessonId })
      .andWhere('history.evaluationType IN (:...types)', {
        types: [EvaluationTypeEnum.SPEAK, EvaluationTypeEnum.ROLEPLAY],
      })
      .orderBy('history.createdAt', 'DESC')
      .getMany();
  }

  async getOthersOverallSummary(userId: string) {
    return await this.historyRepository
      .createQueryBuilder('history')
      .where('history.userId = :userId', { userId })
      .andWhere('history.evaluationType IN (:...types)', {
        types: [EvaluationTypeEnum.SPEAK, EvaluationTypeEnum.ROLEPLAY, EvaluationTypeEnum.DEMO],
      })
      .orderBy('history.createdAt', 'DESC')
      .getMany();
  }

  async getSpeakHistoryForAggregate(params: {
    userId: string;
    lessonId: number;
    wordId?: number;
    referenceText?: string;
    limit?: number;
  }) {
    const qb = this.historyRepository
      .createQueryBuilder('history')
      .where('history.userId = :userId', { userId: params.userId })
      .andWhere('history.lessonId = :lessonId', { lessonId: params.lessonId })
      .andWhere('history.evaluationType = :type', { type: EvaluationTypeEnum.SPEAK })
      .orderBy('history.createdAt', 'DESC');

    if (typeof params.wordId === 'number') {
      qb.andWhere('history.wordId = :wordId', { wordId: params.wordId });
    }

    if (params.referenceText) {
      qb.andWhere('history.referenceText = :referenceText', {
        referenceText: params.referenceText,
      });
    }

    if (params.limit && params.limit > 0) {
      qb.limit(params.limit);
    }

    return await qb.getMany();
  }

  async getSpeakHistoryFolderForAggregate(params: {
    userId: string;
    folderId: string;
    wordId?: number;
    referenceText?: string;
    limit?: number;
  }) {
    const qb = this.historyFolderRepository
      .createQueryBuilder('history')
      .where('history.userId = :userId', { userId: params.userId })
      .andWhere('history.folderId = :folderId', { folderId: params.folderId })
      .orderBy('history.createdAt', 'DESC');

    if (typeof params.wordId === 'number') {
      qb.andWhere('history.wordId = :wordId', { wordId: params.wordId });
    }

    if (params.referenceText) {
      qb.andWhere('history.referenceText = :referenceText', {
        referenceText: params.referenceText,
      });
    }

    if (params.limit && params.limit > 0) {
      qb.limit(params.limit);
    }

    return await qb.getMany();
  }

  async getOverallSummary(userId: string) {
    return await this.historyRepository
      .createQueryBuilder('history')
      .where('history.userId = :userId', { userId })
      .andWhere('history.evaluationType = :type', { type: EvaluationTypeEnum.LEARNING })
      .andWhere('history.stepType IN (:...steps)', {
        steps: [
          LearningStepTypeEnum.VOCABULARY,
          LearningStepTypeEnum.GRAMMAR,
          LearningStepTypeEnum.BLANK,
        ],
      })
      .orderBy('history.createdAt', 'DESC')
      .getMany();
  }

  async findOneSummary(userId: string) {
    return await this.summaryRepository.findOne({
      where: { userId },
      order: { updatedAt: 'DESC' },
    });
  }

  async findOneUserSummary(userId: string) {
    return await this.userSummaryRepository.findOne({ where: { userId } });
  }

  async findOneSummeryByLesson(userId: string, lessonId: number) {
    return await this.summaryRepository.findOne({
      where: { userId, lessonId },
      order: { updatedAt: 'DESC' },
    });
  }

  async createSummary(
    summary: LessonEvaluationSummary,
    dimensions: {
      pronunciation: number;
      fluency: number;
      vocabulary: number;
      grammarDimension: number;
      communication: number;
    },
  ) {
    return this.summaryRepository.create({
      userId: summary.userId,
      lessonId: summary.lessonId,
      learningScore: summary.learningScore,
      speakScore: summary.speakScore,
      roleplayScore: summary.roleplayScore,
      totalEvaluationScore: summary.totalEvaluationScore,
      mappedLevel: summary.mappedLevel,
      dimensions: {
        pronunciation: dimensions.pronunciation,
        fluency: dimensions.fluency,
        vocabulary: dimensions.vocabulary,
        grammar: dimensions.grammarDimension,
        communication: dimensions.communication,
      },
    });
  }

  async saveSummary(summary: LessonEvaluationSummary) {
    return this.summaryRepository.save(summary);
  }

  async createUserSummary(summary: UserEvaluationSummary) {
    return this.userSummaryRepository.create(summary);
  }

  async saveUserSummary(summary: UserEvaluationSummary) {
    return this.userSummaryRepository.save(summary);
  }
}
