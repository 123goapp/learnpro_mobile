import { HistoryRoleplayLivekit } from '@modules/role-play-livekit/entities/history-roleplay-livekit.entity';
import { ProgressRoleplayLivekit } from '@modules/role-play-livekit/entities/progress-roleplay-livekit.entity';
import { HistoryService } from '@modules/role-play-livekit/services/history-roleplay-livekit.service';
import { Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { LessonHistoryService } from '@modules/history/services/lesson-history.service';
import { EvaluationHistory } from '@modules/evaluation/entities/evalution-history.entity';
import { EvaluationTypeEnum } from '@modules/evaluation/const/evaluation.const';
import { CoinTransactionSource } from '@modules/coin/entities/coin-transaction.entity';
import { CoinService } from '@modules/coin/services/coin.service';
import { TypeRoleplayLearning } from '@modules/role-play-livekit/entities/roleplay.entity';
import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';

@Injectable()
export class ChatRoleplayLivekitService {
  constructor(
    private dataSource: DataSource,
    private readonly historyServive: HistoryService,
    private readonly lessonHistoryService: LessonHistoryService,
    private readonly cacheInvalidation: CacheInvalidationService,
    private readonly coinService: CoinService,
  ) {}

  async saveTaskDoneInLesson(
    lessonId: number,
    userId: string,
    taskIds: number[],
    expectedTaskCount = 3,
  ) {
    const history = await this.historyServive.getHistory(userId, lessonId);
    if (!history) return;

    const incoming = Array.from(new Set(taskIds));
    if (incoming.length === 0) return;

    const existing = history.tasks ?? [];
    const merged = Array.from(new Set([...existing, ...incoming]));

    // ✅ Không có task mới thì skip
    const noNewTasks = merged.length === existing.length;
    if (noNewTasks) return;

    const completionStatus = merged.length >= expectedTaskCount;
    const result = await this.historyServive.updateHistoryById(
      history.id,
      merged,
      completionStatus,
    );

    if (completionStatus) {
      // 2026-06-23: standalone (typeLearning != LEARNING) → ROLEPLAY_COMPLETED (+30);
      // LearnPath → COMPLETE_LESSON_ROLEPLAY (+10). Amount từ sourceAmountMap; key GIỮ NGUYÊN.
      const source =
        history.roleplay?.typeLearning === TypeRoleplayLearning.LEARNING
          ? CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY
          : CoinTransactionSource.STANDALONE_ROLEPLAY_COMPLETED;
      // ✅ Bug 3: grant the roleplay-completion reward exactly once per
      // user+lesson. The `noNewTasks` guard above already blocks re-sends of the
      // same tasks, but resultLesson() can reset a lesson's tasks/status, after
      // which a re-completion would re-grant; the idempotency key makes the
      // reward exactly-once regardless of how the result screen is re-hit.
      // Bug 1: attempt-scoped so a roleplay reset + re-completion re-grants. The
      // `attempt` survives the reset (the history row is UPDATEd, not deleted).
      await this.coinService.applyBySourceOnce(
        userId,
        source,
        `complete_roleplay:${userId}:${lessonId}:a${history.attempt ?? 1}`,
      );
    }
    await this.lessonHistoryService.syncFromRoleplay(userId, lessonId);
    await this.invalidateLearningAfterRoleplayChange(userId, lessonId);
    return result;
  }

  async saveProgressLesson(
    lessonId: number,
    userId: string,
    taskId: number,
    aiResponse?: string,
    userResponse?: string,
    isCorrect?: boolean,
  ) {
    let history = await this.historyServive.getHistory(userId, lessonId);

    // ✅ Kiểm tra null TRƯỚC, tạo mới nếu chưa có
    if (!history) {
      history = await this.historyServive.saveHistoryStatusById(userId, lessonId, false);
    }

    const saved = await this.historyServive.saveProgressRecordsAndUpdateStatus(
      history.id,
      history.completionStatus,
      taskId,
      aiResponse,
      userResponse,
      isCorrect,
    );
    await this.lessonHistoryService.syncFromRoleplay(userId, lessonId);
    await this.invalidateLearningAfterRoleplayChange(userId, lessonId);
    return saved;
  }

  async getHistory(userId: string, page: number, limit: number, lessonId?: number) {
    const historyRepo = this.dataSource.getRepository(HistoryRoleplayLivekit);

    const [data, total] = await historyRepo.findAndCount({
      where: { userId, ...(lessonId ? { roleplayId: lessonId } : {}) },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    // FE đọc `data.first` để suy trạng thái HOÀN THÀNH TASK của roleplay
    // (RoleplayDetailViewModel + LessonDetailViewModel: `data.first.tasks` /
    // `.completionStatus`). Một (userId, roleplayId) có thể có NHIỀU history row:
    // 1 row in-progress rỗng bị bỏ dở (tasks=[], cs=false) + 1 row đã hoàn thành
    // (tasks={1,2,3}, cs=true) — và data cũ còn bị CHIA task qua nhiều row. Code
    // cũ `order createdAt DESC` rồi `.reverse()` → `.first` = row CŨ NHẤT (hay
    // trúng row rỗng) → tile hiện 0%/chưa-Done dù row hoàn thành tồn tại.
    // Áp HIGH-WATER-MARK (cùng triết lý getProgress/getAllDataRoleplay §6
    // 2026-06-11): đưa snapshot tiến độ CAO NHẤT lên `.first`.
    const ordered = [...data].sort((a, b) => {
      const sa = a.completionStatus === true ? 1 : 0;
      const sb = b.completionStatus === true ? 1 : 0;
      if (sa !== sb) return sb - sa;
      const pa = a.completionPercentage ?? 0;
      const pb = b.completionPercentage ?? 0;
      if (pa !== pb) return pb - pa;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    // Gộp UNION các task-order đã hoàn thành qua MỌI row (trong trang) vào row
    // dẫn đầu để legacy split-task (task rải nhiều row) vẫn báo đủ; non-destructive
    // cho trường hợp 1 row thường (đã giữ id/createdAt qua spread).
    if (lessonId && ordered.length > 0) {
      const unionTasks = Array.from(
        new Set(ordered.flatMap((h) => h.tasks ?? [])),
      ).sort((x, y) => x - y);
      const anyCompleted = ordered.some((h) => h.completionStatus === true);
      const maxPct = ordered.reduce(
        (m, h) => Math.max(m, h.completionPercentage ?? 0),
        0,
      );
      ordered[0] = {
        ...ordered[0],
        tasks: unionTasks,
        completionStatus: anyCompleted ? true : ordered[0].completionStatus,
        completionPercentage: maxPct,
      } as HistoryRoleplayLivekit;
    }

    return {
      data: ordered,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getProgress(userId: string, lessonId: number, page: number, limit: number) {
    const historyRepo = this.dataSource.getRepository(HistoryRoleplayLivekit);
    const progressRepo = this.dataSource.getRepository(ProgressRoleplayLivekit);

    // Bug 2026-06-11: một (userId, roleplayId) có thể có NHIỀU history row
    // (vd 1 attempt rỗng bị bỏ dở + 1 phiên thật có chat — có thể đã
    // completed). `findOne` cũ KHÔNG order/không lọc → trả NGẪU NHIÊN → hay
    // trúng row RỖNG → FE chat TRỐNG khi vào lại.
    //
    // Cách chọn ĐÚNG + ROBUST: lấy history row có HOẠT ĐỘNG CHAT mới nhất
    // (MAX(progress.createdAt) lớn nhất). Row rỗng (không có progress) bị đẩy
    // xuống cuối (NULLS LAST); nếu KHÔNG row nào có chat thì fallback theo
    // history.createdAt mới nhất (phiên mới bắt đầu, chưa có message). Bất kể
    // completionStatus → luôn trả về thread thật mà user đang xem/tiếp tục.
    const history = await historyRepo
      .createQueryBuilder('h')
      .leftJoin(ProgressRoleplayLivekit, 'p', 'p."historyRoleplayId" = h.id')
      .where('h."userId" = :userId', { userId })
      .andWhere('h."roleplayId" = :lessonId', { lessonId })
      .groupBy('h.id')
      .orderBy('MAX(p."createdAt")', 'DESC', 'NULLS LAST')
      .addOrderBy('h."createdAt"', 'DESC')
      .addOrderBy('h.id', 'DESC')
      .getOne();

    if (!history) return { data: [], meta: { total: 0, page, limit, totalPages: 0 } };

    const [data, total] = await progressRepo
      .createQueryBuilder('progress')
      .leftJoinAndSelect('progress.evaluationHistory', 'evaluationHistory')
      .where('progress.historyRoleplayId = :historyId', { historyId: history.id })
      .orderBy('progress.createdAt', 'DESC')
      .addOrderBy('progress.id', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data: data.reverse(),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async resetProgress(userId: string, lessonId?: number) {
    const result = await this.dataSource.transaction(async (manager) => {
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
          completionPercentage: 0,
        },
      );

      // Bug 1: a reset starts a NEW completion attempt for this roleplay, so the
      // ROLEPLAY +10/+30 idempotency key
      // `complete_roleplay:<user>:<roleplayId>:a<attempt>` rolls over and the
      // reward can be earned again on re-completion. The history row is UPDATEd
      // above (not deleted), so this counter survives.
      await historyRepository.increment({ id: In(historyIds) }, 'attempt', 1);

      // 4. Xóa EvaluationHistory của roleplay này
      const evaluationHistoryRepo = manager.getRepository(EvaluationHistory);
      if (lessonId) {
        await evaluationHistoryRepo.delete({
          userId,
          lessonId,
          evaluationType: EvaluationTypeEnum.ROLEPLAY,
        });
      } else {
        await evaluationHistoryRepo.delete({
          userId,
          evaluationType: EvaluationTypeEnum.ROLEPLAY,
        });
      }

      return {
        success: true,
        count: historyIds.length,
      };
    });

    await this.invalidateLearningAfterRoleplayChange(userId, lessonId);
    return result;
  }

  private async invalidateLearningAfterRoleplayChange(userId: string, lessonId?: number) {
    await this.cacheInvalidation.invalidateLearning(userId, lessonId);
    await this.cacheInvalidation.invalidateLessonHistory(userId, lessonId);
  }
}
