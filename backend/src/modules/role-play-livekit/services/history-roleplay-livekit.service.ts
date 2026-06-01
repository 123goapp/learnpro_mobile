import { Injectable } from '@nestjs/common';
import { HistoryRoleplayLivekit } from '@modules/role-play-livekit/entities/history-roleplay-livekit.entity';
import {
  ProgressRoleplayLivekit,
  UserType,
} from '@modules/role-play-livekit/entities/progress-roleplay-livekit.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';

@Injectable()
export class HistoryService {
  constructor(
    @InjectRepository(HistoryRoleplayLivekit)
    private historyRepo: Repository<HistoryRoleplayLivekit>,
    @InjectRepository(ProgressRoleplayLivekit)
    private progressRepo: Repository<ProgressRoleplayLivekit>,
    private readonly logger: WinstonLoggerService,
    private readonly dataSource: DataSource,
  ) {}

  async resetProgress(userId: string, lessonId?: number) {
    return this.dataSource.transaction(async (manager) => {
      const historyRepository = manager.getRepository(HistoryRoleplayLivekit);
      const progressRepository = manager.getRepository(ProgressRoleplayLivekit);

      // 1. Lấy tất cả history cần reset
      const histories = await historyRepository.find({
        where: lessonId ? { userId, roleplayId: lessonId } : { userId },
      });

      if (!histories.length) return { success: true, count: 0 };

      const historyIds = histories.map((h) => h.id);

      // 2. Xoá toàn bộ progress
      await progressRepository.delete({
        historyRoleplayId: In(historyIds),
      });

      // 3. Reset lại history
      await historyRepository.update(
        { id: In(historyIds) },
        {
          tasks: [],
          completionStatus: null,
        },
      );

      return {
        success: true,
        count: historyIds.length,
      };
    });
  }

  async getHistory(userId: string, roleplayId: number) {
    try {
      return await this.historyRepo
        .createQueryBuilder('h')
        .leftJoinAndSelect('h.progressRoleplay', 'pg')
        .where('h.userId = :userId', { userId })
        .andWhere('h.roleplayId = :roleplayId', { roleplayId })
        .orderBy('pg.sequence', 'ASC')
        .getOne();
    } catch (error) {
      this.logger.log(`[HistoryService.getHistory] failed: ${error}`);
      throw error;
    }
  }

  async getHistoryManyIds(userId: string, roleplayIds: number[]) {
    try {
      return await this.historyRepo
        .createQueryBuilder('h')
        .leftJoinAndSelect('h.progressRoleplay', 'pg')
        .select([
          'h.roleplayId',
          'h.completionStatus',
          'h.completionPercentage',
          'h.tasks',
          'pg.id',
        ])
        .where('h.userId = :userId', { userId })
        .andWhere('h.roleplayId IN (:...ids)', { ids: roleplayIds })
        .orderBy('h.createdAt', 'DESC')
        .getMany();
    } catch (error) {
      this.logger.log(`[HistoryService.getHistoryManyIds] failed: ${error}`);
      throw error;
    }
  }

  async getHistoryWithUserId(userId: string) {
    try {
      return await this.historyRepo
        .createQueryBuilder('h')
        .select(['h.roleplayId'])
        .where('h.userId = :userId', { userId })
        .andWhere('h.completionStatus = true')
        .getMany();
    } catch (error) {
      this.logger.log(`[HistoryService.getHistoryWithUserId] failed: ${error}`);
      throw error;
    }
  }

  async updateHistoryById(historyId: number, tasksMerge: number[], completionStatus: boolean) {
    try {
      console.log('Histories roleplay: ', {
        tasks: tasksMerge,
        completionStatus,
        completionPercentage: Math.round((tasksMerge.length / 3) * 100),
      });

      return await this.historyRepo.update(historyId, {
        tasks: tasksMerge,
        completionStatus,
        completionPercentage: Math.round((tasksMerge.length / 3) * 100),
      });
    } catch (error) {
      this.logger.log(`[HistoryService.updateHistoryById] failed: ${error}`);
      throw error;
    }
  }

  async saveHistoryStatusById(userId: string, lessonId: number, completionStatus: boolean) {
    try {
      return await this.historyRepo.save(
        this.historyRepo.create({
          roleplayId: lessonId,
          userId,
          completionStatus: completionStatus,
        }),
      );
    } catch (error) {
      this.logger.log(`[HistoryService.saveHistoryStatusById] failed: ${error}`);
      throw error;
    }
  }

  async saveProgressRecordsAndUpdateStatus(
    historyId: number,
    completionStatus: boolean,
    taskId: number,
    aiResponse?: string,
    userResponse?: string,
    isCorrect?: boolean,
  ) {
    try {
      await this.historyRepo.update(
        { id: historyId },
        {
          completionStatus: false,
        },
      );

      const records: Partial<ProgressRoleplayLivekit>[] = [];

      if (userResponse) {
        records.push({
          historyRoleplayId: historyId,
          userType: UserType.USER,
          text: userResponse,
          task: taskId,
          isCorrect,
        });
      }

      if (aiResponse) {
        records.push({
          historyRoleplayId: historyId,
          userType: UserType.AI,
          task: taskId,
          text: aiResponse,
        });
      }

      if (records.length > 0) {
        return await this.progressRepo.save(records);
      }
    } catch (error) {
      this.logger.log(`[HistoryService.saveProgressRecordsAndUpdateStatus] failed: ${error}`);
      throw error;
    }
  }

  async saveImproveMessage(lastUserProgressId: number, isImprove: boolean) {
    try {
      return await this.progressRepo
        .createQueryBuilder()
        .update(ProgressRoleplayLivekit)
        .set({ isImprove })
        .where('id = :id', { id: lastUserProgressId })
        .execute();
    } catch (error) {
      this.logger.log(`[HistoryService.saveImproveMessage] failed: ${error}`);
      throw error;
    }
  }

  async saveImproveToProgress(
    progressId: number,
    resultImprove: { improved_sentence: string; explanation: string },
  ) {
    try {
      // FIX: bỏ history query thừa — progressId đã đủ để update
      return await this.progressRepo
        .createQueryBuilder()
        .update(ProgressRoleplayLivekit)
        .set({
          improved_sentence: resultImprove.improved_sentence,
          explanation: resultImprove.explanation,
        })
        .where('id = :id', { id: progressId })
        .andWhere('isImprove = :isImprove', { isImprove: true })
        .execute();
    } catch (error) {
      this.logger.log(`[saveImproveToProgress] failed: ${error}`);
      throw error;
    }
  }
}
