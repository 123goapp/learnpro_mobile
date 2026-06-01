import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThan, Repository } from 'typeorm';
import { UserProgressHistory } from '../entities/history-progress-learning.entity';
import {
  UserProgressLearningLessonHistory,
  UserType as LearningUserType,
} from '../entities/history-progress-learning-lesson.entity';
import { HistoryRoleplayLivekit } from '@modules/role-play-livekit/entities/history-roleplay-livekit.entity';
import {
  ProgressRoleplayLivekit,
  UserType as RoleplayUserType,
} from '@modules/role-play-livekit/entities/progress-roleplay-livekit.entity';
import {
  ILearningResumeMessage,
  ILearningResumeState,
  IRoleplayResumeMessage,
  IRoleplayResumeState,
} from '../interfaces/resume.interface';
import { CacheService } from 'src/common/cache/cache.service';
import { CacheKeyRegistry } from 'src/common/cache/cache-key.registry';
import { CacheTtlRegistry } from 'src/common/cache/cache-ttl.registry';

@Injectable()
export class ResumeService {
  constructor(
    @InjectRepository(UserProgressHistory)
    private readonly progressRepo: Repository<UserProgressHistory>,
    @InjectRepository(UserProgressLearningLessonHistory)
    private readonly messageRepo: Repository<UserProgressLearningLessonHistory>,
    @InjectRepository(HistoryRoleplayLivekit)
    private readonly historyRoleplayRepo: Repository<HistoryRoleplayLivekit>,
    @InjectRepository(ProgressRoleplayLivekit)
    private readonly progressRoleplayRepo: Repository<ProgressRoleplayLivekit>,
    private readonly cacheService: CacheService,
  ) {}

  async getLearningResumeState(userId: string, lessonId: number): Promise<ILearningResumeState> {
    const cacheKey = CacheKeyRegistry.learningResume(userId, lessonId);
    return this.cacheService.remember(cacheKey, CacheTtlRegistry.learningResume(), async () => {
      const progress = await this.progressRepo.findOne({
        where: { userId, lessonId },
        order: { updatedAt: 'DESC', id: 'DESC' },
      });

      if (!progress) {
        return this.buildEmptyLearningState(userId, lessonId);
      }

      const latestUserMessage = await this.messageRepo.findOne({
        where: {
          userProgressHistoryId: progress.id,
          userType: LearningUserType.USER,
        },
        order: { sequence: 'DESC', createdAt: 'DESC', id: 'DESC' },
      });

      if (!latestUserMessage) {
        return this.buildEmptyLearningState(userId, lessonId);
      }

      const aiMessages = await this.fetchLearningAiMessages(progress.id, latestUserMessage);

      if (!aiMessages.length) {
        return this.buildEmptyLearningState(userId, lessonId);
      }

      return {
        isResumable: true,
        userId,
        lessonId,
        progressId: progress.id,
        stepId: latestUserMessage.step ?? undefined,
        blockType: latestUserMessage.blockType ?? undefined,
        word: latestUserMessage.word ?? null,
        userMessage: latestUserMessage.text ?? null,
        userMessageId: latestUserMessage.id,
        aiMessages,
        updatedAt: aiMessages[aiMessages.length - 1]?.createdAt ?? latestUserMessage.updatedAt,
      };
    });
  }

  async getRoleplayResumeState(userId: string, lessonId: number): Promise<IRoleplayResumeState> {
    const cacheKey = CacheKeyRegistry.roleplayResume(userId, lessonId);
    return this.cacheService.remember(cacheKey, CacheTtlRegistry.learningResume(), async () => {
      const history = await this.historyRoleplayRepo.findOne({
        where: { userId, roleplayId: lessonId },
        order: { updatedAt: 'DESC', id: 'DESC' },
      });

      if (!history) {
        return this.buildEmptyRoleplayState(userId, lessonId);
      }

      const latestAiMessage = await this.progressRoleplayRepo.findOne({
        where: {
          historyRoleplayId: history.id,
          userType: RoleplayUserType.AI,
        },
        order: { sequence: 'DESC', createdAt: 'DESC', id: 'DESC' },
      });

      if (!latestAiMessage) {
        return this.buildEmptyRoleplayState(userId, lessonId);
      }

      const aiMessage: IRoleplayResumeMessage = {
        id: latestAiMessage.id,
        content: latestAiMessage.text ?? '',
        createdAt: latestAiMessage.createdAt,
        sequence: latestAiMessage.sequence ?? undefined,
      };

      return {
        isResumable: true,
        userId,
        lessonId,
        historyId: history.id,
        aiMessage,
        updatedAt: latestAiMessage.createdAt,
      };
    });
  }

  private async fetchLearningAiMessages(
    progressId: number,
    latestUserMessage: UserProgressLearningLessonHistory,
  ): Promise<ILearningResumeMessage[]> {
    const aiTypes = [LearningUserType.AI];

    if (latestUserMessage.sequence !== null && latestUserMessage.sequence !== undefined) {
      const records = await this.messageRepo.find({
        where: {
          userProgressHistoryId: progressId,
          userType: In(aiTypes),
          sequence: MoreThan(latestUserMessage.sequence),
        },
        order: { sequence: 'ASC', createdAt: 'ASC', id: 'ASC' },
      });
      return this.mapLearningMessages(records);
    }

    const records = await this.messageRepo.find({
      where: {
        userProgressHistoryId: progressId,
        userType: In(aiTypes),
      },
      order: { createdAt: 'ASC', id: 'ASC' },
    });

    const filtered = records.filter((item) => item.createdAt >= latestUserMessage.createdAt);

    return this.mapLearningMessages(filtered);
  }

  private mapLearningMessages(
    records: UserProgressLearningLessonHistory[],
  ): ILearningResumeMessage[] {
    return records.map((record) => ({
      id: record.id,
      content: record.text ?? '',
      userType: record.userType ?? LearningUserType.AI,
      createdAt: record.createdAt,
      sequence: record.sequence ?? undefined,
      metadata: record.metadata ?? null,
    }));
  }

  private buildEmptyLearningState(userId: string, lessonId: number): ILearningResumeState {
    return {
      isResumable: false,
      userId,
      lessonId,
      aiMessages: [],
    };
  }

  private buildEmptyRoleplayState(userId: string, lessonId: number): IRoleplayResumeState {
    return {
      isResumable: false,
      userId,
      lessonId,
      aiMessage: null,
    };
  }
}
