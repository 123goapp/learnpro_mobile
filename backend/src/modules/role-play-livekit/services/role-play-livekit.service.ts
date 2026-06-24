import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { Profile } from '@modules/profile/entities/profile.entity';
import { UserService } from '@modules/user/services/user.service';
import { Injectable } from '@nestjs/common';
import { Level } from 'src/common/enums/level.enum';
import { DataSource, Repository } from 'typeorm';
import { FilterDataDTO } from '../dto/rolaplay-livekit.dto';
import { CategoryRoleplay } from '../entities/category-roleplay.entity';
import { HistoryRoleplayLivekit } from '../entities/history-roleplay-livekit.entity';
import { Roleplay, TypeRoleplayLearning } from '../entities/roleplay.entity';
import { UserType } from '../entities/progress-roleplay-livekit.entity';
import { HistoryService } from './history-roleplay-livekit.service';
import { CacheLivekitRoleplayService } from 'src/common/cache/cache-livekit-roleplay.service';
import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';
import { CoinService, COIN_COMPLETION_ENSURE_EVENT } from '@modules/coin/services/coin.service';
import { CoinTransactionSource } from '@modules/coin/entities/coin-transaction.entity';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';

@Injectable()
export class RoleplayLivekitService {
  constructor(
    private dataSource: DataSource,
    private userService: UserService,
    private logger: WinstonLoggerService,
    private cacheLivekitRoleplayService: CacheLivekitRoleplayService,
    private historyService: HistoryService,
    private readonly coinService: CoinService,
    private readonly cacheInvalidation: CacheInvalidationService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  private profileRepo(): Repository<Profile> {
    return this.dataSource.getRepository(Profile);
  }

  async getRoleplaysWithCategoryIds(categoryIds: number[]) {
    const roleplayRepo = this.dataSource.getRepository(Roleplay);
    return await roleplayRepo
      .createQueryBuilder('rp')
      .leftJoinAndSelect('rp.tasks', 'tasks')
      .where('rp.categoryId IN (:...categoryIds)', { categoryIds })
      .orderBy('rp.categoryId', 'ASC')
      .addOrderBy('rp.id', 'ASC')
      .addOrderBy('tasks.taskOrder', 'ASC')
      .getMany();
  }

  async getCategoryRoleplayLivekit(hasFilter: boolean, category?: string) {
    const categoryRepo = this.dataSource.getRepository(CategoryRoleplay);
    if (!hasFilter) {
      return await this.cacheLivekitRoleplayService.getCacheCategoryQuery();
    }
    const qb = categoryRepo.createQueryBuilder('category');
    if (category) {
      qb.andWhere('category.name ILIKE :category', {
        category: `%${category}%`,
      });
    }
    return await qb.getMany();
  }

  /**
   * 2026-06-23 — Grant-on-demand cho reward-status (fix "nhận coin báo lỗi" RolePlay bottom-bar + Tab3):
   * reward-status phát COIN_COMPLETION_ENSURE_EVENT khi coin roleplay CHƯA grant → listener gọi
   * getAllDataRoleplay (grant idempotent qua grantRoleplayCompletionCoins, chỉ khi completionStatus=true thật).
   */
  @OnEvent(COIN_COMPLETION_ENSURE_EVENT)
  async ensureRoleplayGrantsOnDemand(payload: { userId: string }): Promise<void> {
    const userId = payload?.userId;
    if (!userId) return;
    try {
      await this.getAllDataRoleplay({ userId } as never);
    } catch {
      // best-effort — lỗi grant on-demand KHÔNG chặn reward-status
    }
  }

  async getAllDataRoleplay(params: FilterDataDTO) {
    const { userId } = params;

    const categories = await this.getCategoryRoleplayLivekit(false);
    if (!categories.length) return { levels: [], categories: [] };

    const allRoleplays = await this.cacheLivekitRoleplayService.getOrSetAllRoleplaysByCatIds();
    const profile = userId ? await this.profileRepo().findOne({ where: { userId } }) : null;
    const selectedLevel = Number(profile?.level ?? Level.A1);
    const currentLevel = Number(profile?.currentLevel ?? selectedLevel);
    const minLevel =
      Number.isFinite(selectedLevel) && selectedLevel > 0 ? selectedLevel : Number(Level.A1);
    const maxLevel =
      Number.isFinite(currentLevel) && currentLevel > 0
        ? Math.max(minLevel, currentLevel)
        : minLevel;

    const sortedRoleplays = [...allRoleplays].sort((a, b) => {
      if ((a.levelId ?? 0) !== (b.levelId ?? 0)) return (a.levelId ?? 0) - (b.levelId ?? 0);
      return a.id - b.id;
    });

    const roleplayByCategory = new Map<number, Roleplay[]>();
    const roleplayIds: number[] = [];
    for (const roleplay of sortedRoleplays) {
      roleplayIds.push(roleplay.id);
      const list = roleplayByCategory.get(roleplay.categoryId);
      if (list) list.push(roleplay);
      else roleplayByCategory.set(roleplay.categoryId, [roleplay]);
    }

    const progressByRoleplayId = new Map<
      number,
      {
        completionStatus: boolean | null;
        completionPercentage: number;
        completedTaskOrders: Set<number>;
      }
    >();

    // A coin once earned must never be denied by a later RESTART. getHistoryManyIds
    // returns ALL rows newest-first and the map below keeps only the newest per
    // roleplay — so a re-entered (completionStatus=false) row would shadow an older
    // completed one and silently skip the grant. Collect the "ever completed" set
    // from the FULL, pre-dedup history list so the reward fires for any roleplay the
    // user ever finished, regardless of the current (possibly restarted) row.
    const completedRoleplayIds = new Set<number>();
    // Bug 1: per-roleplay completion attempt (survives reset) → attempt-scoped
    // coin key so a reset + re-completion re-grants the +10/+30 reward.
    const attemptByRoleplayId = new Map<number, number>();

    if (userId && roleplayIds.length) {
      const histories = await this.historyService.getHistoryManyIds(userId, roleplayIds);
      for (const history of histories) {
        if (history.completionStatus === true) {
          completedRoleplayIds.add(history.roleplayId);
          // 2026-06-24: MAX attempt (KHÔNG last-wins). Reset bump attempt; nếu có
          // nhiều completed row, grant phải dùng attempt CAO NHẤT để khớp
          // reward-status (MAX) → re-completion sau reset được cộng coin.
          attemptByRoleplayId.set(
            history.roleplayId,
            Math.max(attemptByRoleplayId.get(history.roleplayId) ?? 0, history.attempt ?? 1),
          );
        }
        // A genuinely completed roleplay ALWAYS leaves progress_roleplay_livekit
        // child rows behind (every user/AI turn the agent persisted), so
        // `hasChatProgress` is true for completed sessions too. Treating any
        // chat-progress as "in progress" therefore clobbered a real
        // completionStatus=true back to false on the home read — the user
        // finished 3/3 but Home showed "not completed" until a later re-enter
        // wiped the progress rows (resetProgress) and finally surfaced the flag.
        // Fix: NEVER override a row already marked completed. Only fall back to
        // the "in progress → false" signal when the row is NOT completed.
        const isCompleted = history.completionStatus === true;
        const hasChatProgress = (history.progressRoleplay?.length ?? 0) > 0;
        const incoming = {
          completionStatus: (isCompleted
            ? true
            : hasChatProgress
              ? false
              : (history.completionStatus ?? null)) as boolean | null,
          completionPercentage: history.completionPercentage ?? 0,
          completedTaskOrders: new Set<number>(history.tasks ?? []),
        };

        // Bug 2026-06-11: HIGH-WATER-MARK cho display. histories newest-first;
        // SAU khi hoàn thành (row completed), vào lại tạo row IN-PROGRESS mới
        // (get_or_create chỉ tái dùng row chưa-completed) → row mới (0%, có
        // chat) là NEWEST → "first-wins" cũ ghi đè completionStatus=false, %=0
        // → Home hiện 0% dù đã hoàn thành. Fix: một roleplay ĐÃ TỪNG hoàn thành
        // phải GIỮ trạng thái completed + % cao nhất, KHÔNG để re-attempt mới
        // che. (Đồng bộ triết lý sticky-unlock của Learning.) Reset xoá hẳn
        // history row (CASCADE) nên không "kẹt" completed sai sau reset.
        const existing = progressByRoleplayId.get(history.roleplayId);
        const overrides =
          !existing ||
          (isCompleted &&
            (existing.completionStatus !== true ||
              incoming.completionPercentage > existing.completionPercentage));
        if (overrides) {
          progressByRoleplayId.set(history.roleplayId, incoming);
        }
      }
    }

    await this.grantRoleplayCompletionCoins(
      userId,
      sortedRoleplays,
      completedRoleplayIds,
      attemptByRoleplayId,
    );

    return categories.map((category) => ({
      ...category,
      roleplays: (roleplayByCategory.get(category.id) ?? []).map((roleplay) => {
        const progress = progressByRoleplayId.get(roleplay.id);
        const completionStatus =
          roleplay.levelId && roleplay.levelId <= maxLevel
            ? (progress?.completionStatus ?? false)
            : null;
        return {
          ...roleplay,
          timeSilientLearn: '00:00 - 00:04',
          timeVoiceLearn: '00:04 - 00:10',
          completionStatus,
          completionPercentage: progress?.completionPercentage ?? 0,
          tasks: (roleplay.tasks ?? []).map((task) => ({
            ...task,
            // Coalesce the per-task EXAMPLE to a non-null string so the FE
            // task-detail "Ví dụ" never spins waiting on a null column value
            // (some legacy rows were imported before `example` was persisted).
            example: task.example ?? '',
            statusTask: progress?.completedTaskOrders.has(task.taskOrder) ?? false,
          })),
        };
      }),
    }));
  }

  /**
   * Backend-side safety net for the STANDALONE-ROLEPLAY completion coin reward
   * (+30 for non-LEARNING roleplays, +10 for LEARNING) on the agent-driven flow.
   *
   * Root cause (same family as the LEARN/learning-path fix): agent-roleplay writes
   * `history_roleplay_livekit.completionStatus` DIRECTLY via SQL and never calls
   * `.../save-task-done` (where `saveTaskDoneInLesson` holds the grant). So for the
   * roleplay LIST on Home (category roleplays, `typeLearning !== LEARNING` → +30)
   * the coin was never persisted — verified in prod (roleplayId 1104, ROLEPLAY,
   * NOT in any lesson_bundle, completionStatus=true, zero coin rows). The
   * learning-PATH roleplays (in lesson_bundle, LEARNING → +10) are caught by
   * `LearningService.getLessonSummaries`; this covers the rest.
   *
   * `getAllDataRoleplay` is the read path the app RELIABLY hits when returning to
   * the roleplay Home list right after completion (histories read fresh, no cache).
   * We grant idempotently with the SAME key as `saveTaskDoneInLesson`
   * (`complete_roleplay:${userId}:${roleplayId}`) and the SAME amount rule
   * (LEARNING → default 10, otherwise 30), so the reward is exactly-once across
   * every entry path. Best-effort: a coin failure must never break the Home list.
   */
  private async grantRoleplayCompletionCoins(
    userId: string | undefined,
    roleplays: Roleplay[],
    completedRoleplayIds: Set<number>,
    attemptByRoleplayId: Map<number, number>,
  ): Promise<void> {
    if (!userId || completedRoleplayIds.size === 0) {
      return;
    }

    try {
      const typeById = new Map<number, TypeRoleplayLearning | undefined>();
      for (const rp of roleplays) {
        typeById.set(rp.id, rp.typeLearning);
      }

      for (const roleplayId of completedRoleplayIds) {
        // 2026-06-23: standalone (bottom-bar/My RolePlay, typeLearning != LEARNING) → source RIÊNG
        // ROLEPLAY_COMPLETED (+30); LearnPath Tab3 → COMPLETE_LESSON_ROLEPLAY (+10). Amount
        // lấy từ sourceAmountMap (bỏ override). Idempotency key GIỮ NGUYÊN `complete_roleplay:...` →
        // grant cũ (đã có key) KHÔNG bị re-grant khi đổi source.
        const source =
          typeById.get(roleplayId) === TypeRoleplayLearning.LEARNING
            ? CoinTransactionSource.COMPLETE_LESSON_ROLEPLAY
            : CoinTransactionSource.STANDALONE_ROLEPLAY_COMPLETED;
        // Bug 1: attempt-scoped key so a roleplay reset + re-completion re-grants
        // the reward. `attempt` survives the reset (history row is UPDATEd, not
        // deleted) and is bumped in resetProgress(); defaults to 1 for rows that
        // predate the column / were never reset.
        const attempt = attemptByRoleplayId.get(roleplayId) ?? 1;
        await this.coinService.applyBySourceOnce(
          userId,
          source,
          `complete_roleplay:${userId}:${roleplayId}:a${attempt}`,
        );
      }
    } catch (err) {
      // Best-effort: the completion-coin grant is a side effect layered on top of
      // a read path — it must never block the roleplay Home list render. Log so a
      // silent grant regression is observable.
      this.logger?.error?.(
        `[RoleplayCoin] grant failed user=${userId}: ${(err as Error)?.message ?? err}`,
        (err as Error)?.stack ?? '',
      );
    }
  }

  async getBannerDataRoleplay(userId: string) {
    try {
      const user = await this.userService.findOne(userId);
      // Lấy toàn bộ history done của user (tất cả level)
      const allDoneHistories = await this.historyService.getHistoryWithUserId(userId);

      const doneIds = new Set(allDoneHistories.map((h) => h.roleplayId));
      // Bỏ filter level khi check done hết — lấy TẤT CẢ bài trong DB
      const allRoleplays = await this.cacheLivekitRoleplayService.getCacheAllRoleplays();

      // Nếu done hết toàn bộ DB → ẩn banner
      const allDone = allRoleplays.every((rp) => doneIds.has(rp.id));
      if (allDone) return null;

      // Luôn lấy đủ 3 bài theo thứ tự ưu tiên: 1. Đúng level -> 2. Level cao hơn -> 3. Level thấp hơn
      const undoneRoleplays = [
        ...allRoleplays.filter(
          (rp) => rp.levelId === user.data.profile.level && !doneIds.has(rp.id),
        ),
        ...allRoleplays.filter((rp) => rp.levelId > user.data.profile.level && !doneIds.has(rp.id)),
      ];

      const allRoleplayIds = [...undoneRoleplays.values()].flat().map((rp) => rp.id);
      const completionMap = new Map<number, boolean | null>();

      const historiesMap = new Map<number, number[]>();
      if (userId && allRoleplayIds.length) {
        const histories = await this.historyService.getHistoryManyIds(userId, allRoleplayIds);

        for (const h of histories) {
          if (!completionMap.has(h.roleplayId)) {
            completionMap.set(h.roleplayId, h.completionStatus ?? null);
          }
          if (!historiesMap.has(h.roleplayId)) {
            historiesMap.set(h.roleplayId, h.tasks ?? []);
          }
        }
      }

      return undoneRoleplays.slice(0, 3).map((rp) => ({
        ...rp,
        completionStatus: completionMap.get(rp.id) ?? null,
        completedTasks: historiesMap.get(rp.id) ?? [],
      }));
    } catch (error) {
      this.logger.log(`Get banner data roleplay error: ${error}`);
    }
  }

  async getLessonDetail(lessonId: number) {
    // Lấy roleplay + tasks
    const roleplay = await this.cacheLivekitRoleplayService.getCacheRoleplayDetailLesson(lessonId);

    if (!roleplay) return null;

    return {
      roleplay,
      // Coalesce each task's EXAMPLE to a non-null string so the FE task-detail
      // "Ví dụ" renders immediately instead of waiting on a null column value.
      tasks: (roleplay.tasks ?? []).map((task) => ({
        ...task,
        example: task.example ?? '',
      })),
    };
  }

  private async getNextLesson(
    roleplayRepo: Repository<Roleplay>,
    userId: string,
    roleplayId: number,
  ): Promise<Roleplay | null> {
    return roleplayRepo
      .createQueryBuilder('r')
      .leftJoinAndSelect('r.tasks', 'tasks')
      .where('r.id > :roleplayId', { roleplayId })
      .orderBy('r.id', 'ASC')
      .addOrderBy('tasks.taskOrder', 'ASC')
      .getOne();
  }

  async resultLesson(userId: string, roleplayId: number) {
    // Bug 2026-06-12 (1b): agent-roleplay ghi history_roleplay_livekit cs=true
    // TRỰC TIẾP (không qua backend) → cache `learningList` (LearnPath list, gồm
    // roleplay completion qua getLessonSummaries) KHÔNG bị xoá → LearnPath vẫn
    // hiện CHƯA Done tới khi FE vào lại roleplay (getProgress/getHistory mới
    // invalidate). FE GỌI endpoint result NGAY khi hiện màn Kết quả → invalidate
    // tại đây để thoát ra LearnPath thấy Done LIỀN (không cần vào lại).
    await this.cacheInvalidation.invalidateLearning(userId).catch(() => undefined);
    // Bug 2026-06-12 (Home Giao tiếp = 0): agent ghi history_roleplay_livekit.summaryFeedback
    // (comm/grammar/vocab) TRỰC TIẾP → afterEvaluationHistorySaved KHÔNG chạy → KHÔNG có dòng
    // RolePlay trong lesson_evaluation_summaries → getLevelScopedSnapshot avg communication = 0.
    // FE gọi result NGAY khi hiện màn Kết quả → recompute per-lesson summary tại đây (qua event
    // để tránh circular-dep EvaluationModule ↔ RolePlayLivekitModule). Best-effort.
    this.eventEmitter.emit('lesson.summary.recompute', { userId, lessonId: roleplayId });
    const roleplayRepo = this.dataSource.getRepository(Roleplay);
    const NUMBER_OF_TASKS = 3;
    const nextLesson = await this.getNextLesson(roleplayRepo, userId, roleplayId);

    const history = await this.historyService.getHistory(userId, roleplayId);

    let historyNext: HistoryRoleplayLivekit | null = null;
    if (nextLesson) {
      historyNext = await this.historyService.getHistory(userId, nextLesson.id);
      if (
        historyNext &&
        (historyNext.completionStatus === true ||
          (historyNext.tasks && historyNext.tasks.length >= NUMBER_OF_TASKS))
      ) {
        await this.historyService.resetProgress(userId, nextLesson.id);
        historyNext = null;
      }
    }

    if (!history) {
      return {
        messageCounted: 0,
        messagesImprove: [],
        nextLesson: nextLesson
          ? { ...nextLesson, completionStatus: historyNext ? historyNext.completionStatus : null }
          : null,
      };
    }

    const progressMessage =
      history.progressRoleplay.filter((message) => message.userType === UserType.USER) ?? [];

    const messagesImprove = progressMessage
      .filter((item) => item.isImprove === true)
      .map((message) => ({
        userMessage: message.text,
        improved_sentence: message.improved_sentence,
        explanation: message.explanation,
      }));

    return {
      messageCounted: progressMessage.length,
      messagesImprove,
      nextLesson: nextLesson
        ? { ...nextLesson, completionStatus: historyNext ? historyNext.completionStatus : null }
        : null,
    };
  }
}
