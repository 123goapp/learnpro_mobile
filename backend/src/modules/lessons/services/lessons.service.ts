import { ChatRoleplayLivekitService } from '@modules/chat-roleplay-livekit/services/chat-roleplay-livekit.service';
import { CoinTransactionSource } from '@modules/coin/entities/coin-transaction.entity';
import { CoinService } from '@modules/coin/services/coin.service';
import { StreakService } from '@modules/streak/services/streak.service';
import { EvaluationTypeEnum } from '@modules/evaluation/const/evaluation.const';
import { EvaluationHistory } from '@modules/evaluation/entities/evalution-history.entity';
import { EvaluationService } from '@modules/evaluation/services/evaluation.service';
import { EvaluationHistoryService } from '@modules/evaluation/services/evalution-history.service';
import {
  UserProgressLearningLessonHistory,
  UserType,
} from '@modules/history/entities/history-progress-learning-lesson.entity';
import { UserProgressHistory } from '@modules/history/entities/history-progress-learning.entity';
import { LessonHistorySummary } from '@modules/history/entities/lesson-history.entity';
import { LessonPartEnum } from '@modules/history/enums/lesson-part.enum';
import { UserProgressLessonHistoryService } from '@modules/history/services/progress-lesson.service';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { OpenAIService } from '@modules/openai/services/openai.service';
import { HistoryRoleplayLivekit } from '@modules/role-play-livekit/entities/history-roleplay-livekit.entity';
import { Roleplay } from '@modules/role-play-livekit/entities/roleplay.entity';
import { Speak } from '@modules/speaks/entities/speak.entity';
import { SpeakProgressService } from '@modules/speaks/services/histories-speak.service';
import { Step, StepType } from '@modules/step/entities/step.entity';
import { HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { PronunciationAssessmentResult } from '@share/utils/evalution.utils';
import { toIntDeep } from '@share/utils/format-int.utils';
import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';
import { CacheKeyRegistry } from 'src/common/cache/cache-key.registry';
import { CacheLockService } from 'src/common/cache/cache-lock.service';
import { CacheTtlRegistry } from 'src/common/cache/cache-ttl.registry';
import { CacheService } from 'src/common/cache/cache.service';
import { Repository } from 'typeorm';
import { LessonBundle } from '@modules/lessons/entities/lesson-bundle.entity';
import { splitLatestSessions } from '@modules/lessons/services/session-delta.util';
@Injectable()
export class LessonsService {
  constructor(
    @InjectRepository(LessonBundle)
    private readonly bundleRepo: Repository<LessonBundle>,
    @InjectRepository(EvaluationHistory)
    private readonly evalRepo: Repository<EvaluationHistory>,
    @InjectRepository(UserProgressLearningLessonHistory)
    private readonly learningHistoryRepo: Repository<UserProgressLearningLessonHistory>,
    @InjectRepository(LessonHistorySummary)
    private readonly lessonSummaryRepo: Repository<LessonHistorySummary>,
    @InjectRepository(HistoryRoleplayLivekit)
    private readonly roleplayHistoryRepo: Repository<HistoryRoleplayLivekit>,

    @InjectRepository(Speak) private speakRepo: Repository<Speak>,
    @InjectRepository(Roleplay) private roleplayRepo: Repository<Roleplay>,

    private readonly cacheService: CacheService,
    private readonly openaiService: OpenAIService,
    private readonly logger: WinstonLoggerService,
    private readonly evaluationHistoryService: EvaluationHistoryService,
    private readonly evaluationService: EvaluationService,

    private readonly chatRoleplayLivekitService: ChatRoleplayLivekitService,
    private readonly speakProgressService: SpeakProgressService,
    private readonly historiesLearningPathService: UserProgressLessonHistoryService,
    private readonly cacheInvalidation: CacheInvalidationService,
    private readonly cacheLockService: CacheLockService,
    private readonly coinService: CoinService,
    private readonly streakService: StreakService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * Bug 2026-06-05 (streak not shown on new-day tab completion): advance the
   * daily streak when the user finishes ANY LearnPath tab. Called best-effort
   * from the tab RESULT endpoints (the "đã học xong" moment). The streak
   * service gates on "actually scored today", so re-viewing an old result or
   * just opening the app on a later day does NOT inflate the streak. Never
   * throws — the streak is a side effect layered on the result read.
   */
  private async advanceStreakOnTabFinish(userId: string): Promise<void> {
    if (!userId) return;
    try {
      await this.streakService.recordSessionCompleteIfStudiedToday(userId);
    } catch {
      // swallow — must never block the result response
    }
  }

  async resetLesson(userId: string, lessonId: number) {
    const lockKey = `lesson:reset:${userId}:${lessonId}`;
    const acquired = await this.cacheLockService.acquire(lockKey, 15);

    if (!acquired) {
      throw new HttpException('RESET_LESSON_IN_PROGRESS', HttpStatus.TOO_MANY_REQUESTS);
    }

    try {
      const lessonBundle = await this.bundleRepo.findOne({
        where: { id: lessonId },
        relations: ['roleplay', 'speak', 'learningLesson'],
      });

      if (!lessonBundle) {
        throw new NotFoundException(`Lesson bundle not found: ${lessonId}`);
      }

      const stepResult: Record<string, boolean | string> = {};

      if (lessonBundle.roleplay) {
        await this.chatRoleplayLivekitService.resetProgress(userId, lessonBundle.roleplay.id);
        stepResult.roleplayReset = true;
      } else {
        stepResult.roleplayReset = 'skip';
      }

      if (lessonBundle.speak) {
        await this.speakProgressService.reset(lessonBundle.speak.id, userId);
        stepResult.speakReset = true;
      } else {
        stepResult.speakReset = 'skip';
      }

      if (lessonBundle.learningLesson) {
        try {
          await this.historiesLearningPathService.deleteUserProgress({
            userId,
            lessonId: lessonBundle.learningLesson.id,
          });
          stepResult.learningReset = true;
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : String(error);
          if (
            message.includes('Không tìm thấy tiến trình học cho bài học này') ||
            message.includes(
              'Không thể xoá tiến trình học: Không tìm thấy tiến trình học cho bài học này',
            )
          ) {
            stepResult.learningReset = 'skip';
          } else {
            throw error;
          }
        }
      } else {
        stepResult.learningReset = 'skip';
      }

      const historiesLessonBundle = await this.lessonSummaryRepo.findOne({
        where: {
          userId,
          lessonId,
        },
      });

      if (historiesLessonBundle) {
        historiesLessonBundle.completionPercentage = 0;
        historiesLessonBundle.currentPart = LessonPartEnum.LEARNING;
        historiesLessonBundle.completionStatus = null;
        historiesLessonBundle.taskDone = 0;
        historiesLessonBundle.vocabDone = 0;
        // ✅ Over-grant fix: a full reset starts a NEW completion attempt, so the
        // next "all 3 tabs at 100%" earns a fresh +20 (COMPLETE_ALL_TABS) under a
        // new idempotency key, while re-opening the result screen within the same
        // attempt stays exactly-once.
        historiesLessonBundle.attempt = (historiesLessonBundle.attempt ?? 1) + 1;
        await this.lessonSummaryRepo.save(historiesLessonBundle);
        stepResult.lessonSummaryReset = true;
      } else {
        stepResult.lessonSummaryReset = 'skip';
      }

      await this.cacheService.del(CacheKeyRegistry.lessonResultRoleplay(userId, lessonId));
      await this.cacheService.del(CacheKeyRegistry.lessonResultLearning(userId, lessonId));
      await this.cacheService.del(CacheKeyRegistry.lessonResultSpeak(userId, lessonId));
      await this.cacheService.del(CacheKeyRegistry.lessonResultOverall(userId, lessonId));
      await this.cacheService.del(CacheKeyRegistry.lessonHistorySummary(userId, lessonId));
      await this.cacheService.delByPattern(CacheKeyRegistry.lessonHistoryListPattern(userId));
      stepResult.cacheCleared = true;

      if (lessonBundle.learningLesson) {
        await this.cacheInvalidation.invalidateLearning(userId, lessonBundle.learningLesson.id);
        stepResult.learningCacheInvalidated = true;
      } else {
        stepResult.learningCacheInvalidated = 'skip';
      }

      // Reset xoá raw evaluation_histories nhưng KHÔNG đụng user_evaluation_summaries
      // → Home đọc điểm cũ (stale). Phát event để EvaluationService recompute điểm
      // Home từ raw còn lại → vocab/grammar (và pron/fluency/comm) tụt đúng.
      this.eventEmitter.emit('user.summary.recompute', { userId });

      return {
        message: 'Delete Success',
        data: stepResult,
      };
    } finally {
      await this.cacheLockService.release(lockKey);
    }
  }

  async getLessonDetail(lessonBundleId: number) {
    const cacheKey = CacheKeyRegistry.lessonsBundleDetail(lessonBundleId);
    const bundle = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.lessonResult(),
      async () =>
        await this.bundleRepo.findOne({
          where: { id: lessonBundleId },
          relations: [
            'learningLesson',
            'speak',
            'speak.steps.speakContents',
            'roleplay',
            'roleplay.tasks',
          ],
        }),
    );

    if (!bundle) {
      throw new NotFoundException(`Lesson bundle not found: ${lessonBundleId}`);
    }

    return {
      learning: bundle.learningLesson ?? null,
      speak: {
        id: bundle.speak.id,
        steps: bundle.speak.steps.map((step) => step.speakContents) ?? null,
      },
      roleplay: bundle.roleplay ?? null,
    };
  }

  private avg(values: Array<number | null | undefined>, ignoreZero = false): number {
    const filtered = values.filter((v) => typeof v === 'number' && !Number.isNaN(v)) as number[];
    const usable = ignoreZero ? filtered.filter((v) => v > 0) : filtered;
    if (usable.length === 0) return 0;
    return usable.reduce((s, v) => s + v, 0) / usable.length;
  }

  private avgBy<T>(
    items: T[],
    getter: (item: T) => number | null | undefined,
    ignoreZero = false,
  ): number {
    return this.avg(items.map(getter), ignoreZero);
  }

  private getGptNumber(
    history: EvaluationHistory,
    key: 'grammar_score' | 'vocab_score' | 'comm_score',
  ) {
    const gpt = (history.evaluationResult as Record<string, unknown>)?.gpt_eval as
      | { grammar_score?: number; vocab_score?: number; comm_score?: number }
      | undefined;
    return gpt?.[key] ?? 0;
  }

  /**
   * Read a holistic 0-100 score from the LiveKit RolePlay agent's persisted
   * summaryFeedback blob (history_roleplay_livekit.summaryFeedback). The agent
   * stores comm_score/grammar_score/vocab_score there but does NOT write a
   * gpt_eval block on the per-utterance evaluation_histories rows, so the
   * Result-screen grammar score must come from here. Returns null (not 0) when
   * the key is missing/invalid so the caller can fall back to the legacy path.
   */
  private getFeedbackScore(
    feedback: Record<string, unknown> | null,
    key: 'grammar_score' | 'vocab_score' | 'comm_score',
  ): number | null {
    if (!feedback) return null;
    const raw = feedback[key];
    if (typeof raw !== 'number' || Number.isNaN(raw)) return null;
    return Math.max(0, Math.min(100, Math.round(raw)));
  }

  /**
   * Bug 2026-06-05 (Demo Learning per-word popup): the Demo agent does not
   * generate an AI feedback sentence, so the popup's `message` was blank. Build
   * a deterministic, score-driven Vietnamese feedback line (NO LLM call — keeps
   * it instant and off the CPU-starved agent host). Praise band from the
   * pronunciation score + a tip pointing at the weakest sub-metric. Grammar is
   * intentionally excluded (not scored in Demo).
   */
  private buildDemoWordFeedback(history: EvaluationHistory): string {
    const pron =
      typeof history.pronunciationScore === 'number' ? history.pronunciationScore : 0;
    let praise: string;
    if (pron >= 85) praise = 'Phát âm rất tốt! 👏';
    else if (pron >= 70) praise = 'Phát âm khá tốt. 🙂';
    else if (pron >= 50) praise = 'Phát âm tạm ổn, luyện thêm nhé.';
    else praise = 'Hãy đọc chậm và rõ từng âm hơn nhé. 💪';

    const metrics: Array<[string, number]> = [
      ['độ trôi chảy', typeof history.fluencyScore === 'number' ? history.fluencyScore : 100],
      ['ngữ điệu', typeof history.prosodyScore === 'number' ? history.prosodyScore : 100],
      [
        'độ đầy đủ của câu',
        typeof history.completenessScore === 'number' ? history.completenessScore : 100,
      ],
    ];
    const weakest = metrics.reduce((a, b) => (b[1] < a[1] ? b : a));
    const tip = weakest[1] < 70 ? ` Cần cải thiện ${weakest[0]}.` : '';
    return praise + tip;
  }

  private extractWordScores(raw?: PronunciationAssessmentResult | null) {
    const words = raw?.NBest?.[0]?.Words ?? [];
    return words
      .map((w) => ({
        word: w.Word ?? '',
        accuracyScore: typeof w.AccuracyScore === 'number' ? w.AccuracyScore : null,
        errorType: w.ErrorType ?? null,
      }))
      .filter((w) => w.word);
  }

  private extractLowPronWords(
    history: EvaluationHistory,
    threshold = 50,
  ): Array<{
    word: string;
    accuracyScore: number | null;
    errorType: string | null;
    pronScore: number | null;
    sentence: string | null;
    historyId: string;
    createdAt: Date;
  }> {
    const raw = history.rawAssessmentResponse as PronunciationAssessmentResult | null | undefined;
    const wordScores = this.extractWordScores(raw);
    const pronScore =
      typeof history.pronunciationScore === 'number' ? history.pronunciationScore : null;
    const sentence = history.referenceText ?? history.recognizedText ?? null;
    return wordScores
      .filter((w) => typeof w.accuracyScore === 'number' && w.accuracyScore < threshold && w.word)
      .map((w) => ({
        word: w.word,
        accuracyScore: w.accuracyScore,
        errorType: w.errorType,
        pronScore,
        sentence,
        historyId: history.id,
        createdAt: history.createdAt,
      }));
  }

  private mapHistoryItem(history: EvaluationHistory) {
    const raw = history.rawAssessmentResponse as PronunciationAssessmentResult | null | undefined;
    const wordScores = this.extractWordScores(raw);
    return {
      id: history.id,
      evaluationType: history.evaluationType,
      stepType: history.stepType ?? null,
      wordId: history.wordId ?? null,
      referenceText: history.referenceText ?? null,
      recognizedText: history.recognizedText ?? null,
      sentence: history.referenceText ?? history.recognizedText ?? null,
      totalScore: history.finalScore ?? history.pronunciationScore ?? 0,
      wordScores,
      createdAt: history.createdAt,
    };
  }

  async getContinueLessonBundle(lessonBundleId: number, userId: string) {
    const bundle = await this.bundleRepo.findOne({
      where: { id: lessonBundleId },
      relations: ['learningLesson'],
    });
    if (!bundle?.learningLesson?.id) {
      throw new NotFoundException(`Lesson bundle not found: ${lessonBundleId}`);
    }

    const allHistories = await this.evalRepo
      .createQueryBuilder('h')
      .select([
        'h.id',
        'h.evaluationType',
        'h.stepType',
        'h.wordId',
        'h.referenceText',
        'h.recognizedText',
        'h.finalScore',
        'h.pronunciationScore',
        'h.rawAssessmentResponse',
        'h.createdAt',
      ])
      .where('h.userId = :userId', { userId })
      .andWhere('h.lessonId = :lessonId', { lessonId: bundle.learningLesson.id })
      .andWhere('h.evaluationType IN (:...types)', {
        types: [EvaluationTypeEnum.LEARNING, EvaluationTypeEnum.SPEAK, EvaluationTypeEnum.ROLEPLAY],
      })
      .orderBy('h.createdAt', 'DESC')
      .getMany();

    const histories = allHistories.filter((h) => h.evaluationType === EvaluationTypeEnum.LEARNING);
    const speakHistories = allHistories.filter(
      (h) => h.evaluationType === EvaluationTypeEnum.SPEAK,
    );
    const roleplayHistories = allHistories.filter(
      (h) => h.evaluationType === EvaluationTypeEnum.ROLEPLAY,
    );

    const learningItems = histories.map((h) => this.mapHistoryItem(h));
    const speakItems = speakHistories.map((h) => this.mapHistoryItem(h));
    const roleplayItems = roleplayHistories.map((h) => this.mapHistoryItem(h));

    return {
      lessonBundleId,
      lessonId: bundle.learningLesson.id,
      learning: {
        totalScore: this.avgBy(histories, (h) => h.finalScore),
        items: learningItems,
      },
      speak: {
        totalScore: this.avgBy(speakHistories, (h) => h.finalScore),
        items: speakItems,
      },
      roleplay: {
        totalScore: this.avgBy(roleplayHistories, (h) => h.finalScore),
        items: roleplayItems,
      },
    };
  }

  private percent(done: number, total: number): number {
    if (!total) return 0;
    return (done / total) * 100;
  }

  private rowCountMap<T extends string>(
    rows: Array<{ type: T; cnt: string | number }>,
  ): Partial<Record<T, number>> {
    return rows.reduce<Partial<Record<T, number>>>((acc, row) => {
      acc[row.type] = Number(row.cnt ?? 0);
      return acc;
    }, {});
  }

  private async buildLearningResult(lessonBundleId: number, userId: string) {
    const bundle = await this.bundleRepo.findOne({
      where: { id: lessonBundleId },
      relations: ['learningLesson'],
    });

    if (!bundle?.learningLesson?.id) {
      throw new NotFoundException(`Lesson bundle not found: ${lessonBundleId}`);
    }

    const lessonId = bundle.learningLesson.id;

    // Score sources (CRITICAL — see also `tests/.../learning.service.spec.ts`):
    //
    // The previous query joined `user_progress_learning_lesson_history.step`
    // against `steps.id` to count "correct" turns. The Python LearnPath
    // agent doesn't populate `h.step` as an FK (it stores a logical step
    // counter), and never sets `h.isCorrect=true`, so that join returned 0
    // rows and Grammar/Vocabulary on the Result screen were always 0.
    //
    // The agent DOES write authoritative score data to `evaluation_histories`
    // every time the `record_attempt` tool fires:
    //   - step_type = 'vocabulary' for vocab attempts
    //   - step_type = 'blank'      for fill-blank attempts
    //   - final_score = 85-95 if correct+first-try, 70-80 if correct+retry,
    //                   30-50 if wrong  (see agent_main.py:record_attempt)
    //
    // We use final_score >= 70 as the "correct" threshold (matches the
    // demo's `correct && first_attempt` check on attempt_log).
    const ATTEMPT_STEP_TYPES = ['vocabulary', 'blank'];

    const evalCountRows = await this.evalRepo
      .createQueryBuilder('h')
      .where('h.userId = :userId', { userId })
      .andWhere('h.lessonId = :lessonId', { lessonId })
      .andWhere('h.evaluationType = :type', { type: EvaluationTypeEnum.LEARNING })
      .andWhere('h.stepType IN (:...stepTypes)', { stepTypes: ATTEMPT_STEP_TYPES })
      .select('h.stepType', 'stepType')
      .addSelect('COUNT(*)', 'total')
      .addSelect("COUNT(*) FILTER (WHERE h.finalScore >= 70)", 'correct')
      .groupBy('h.stepType')
      .getRawMany<{ stepType: string; total: string; correct: string }>();

    const histories = await this.evalRepo.find({
      where: {
        userId,
        lessonId,
        evaluationType: EvaluationTypeEnum.LEARNING,
      },
      select: {
        id: true,
        finalScore: true,
        createdAt: true,
      },
      order: { createdAt: 'DESC' },
    });

    const vocabAggr = evalCountRows.find((r) => r.stepType === 'vocabulary');
    const blankAggr = evalCountRows.find((r) => r.stepType === 'blank');

    const percentVocabs = vocabAggr
      ? this.percent(Number(vocabAggr.correct), Number(vocabAggr.total))
      : 0;
    const percentGrammar = blankAggr
      ? this.percent(Number(blankAggr.correct), Number(blankAggr.total))
      : 0;

    // The Result screen shows THIS practice session's score and a delta vs the
    // single immediately-previous session of this lesson (rows clustered by
    // time-gap). A first-time learner has only the current session → no
    // previous → no delta. (was histories.slice(1) + an all-time average, which
    // showed a bogus delta to first-time users and averaged every session.)
    const { current: currentHistories, previous: previousHistories } =
      splitLatestSessions(histories);

    const averageScore = currentHistories.length
      ? this.avgBy(currentHistories, (h) => h.finalScore)
      : 0;

    const previousAverageScore = previousHistories.length
      ? this.avgBy(previousHistories, (h) => h.finalScore)
      : null;

    const history = this.evaluationHistoryService.buildHistory({
      userId: userId,
      lessonId: bundle.learningLesson.id,
      evaluationType: EvaluationTypeEnum.LEARNING,
      finalScore: averageScore,
      evaluationResult: { grammar_score: percentGrammar, vocab_score: percentVocabs },
    });

    this.evaluationService.fireAndForgetSave(history, userId, bundle.learningLesson.id);

    return {
      lessonBundleId,
      lessonId,
      averageScore,
      averageSkillScores: [
        {
          skill: 'grammar',
          score: percentGrammar,
        },
        {
          skill: 'vocabulary',
          score: percentVocabs,
        },
      ],
      // Bug 2026-06-22: previous=0 (cluster bước vocab/grammar final_score NULL → avgBy=0) KHÔNG phải
      // lần học trước THẬT → delta null (tránh delta = current − 0 = full score ở lesson học lần đầu có vocab).
      deltaAverageScore:
        previousAverageScore !== null && previousAverageScore > 0
          ? averageScore - previousAverageScore
          : null,
      // deltaAverageScore: 11,
    };
  }

  async getLearningResult(lessonBundleId: number, userId: string) {
    // Bug 2026-06-05: viewing a tab result is the "finished a tab" moment → try
    // to advance the daily streak (gated to "scored today" inside the service).
    await this.advanceStreakOnTabFinish(userId);
    // Mục 1 (2026-06-14): xem màn Kết quả = ranh giới phiên → chốt snapshot tổng
    // Home để tính delta đúng (Learning summary đã current từ per-utterance saves).
    await this.evaluationService.snapshotHomeTotal(userId).catch(() => undefined);
    const cacheKey = CacheKeyRegistry.lessonResultLearning(userId, lessonBundleId);
    return this.cacheService.remember(cacheKey, CacheTtlRegistry.lessonResult(), async () =>
      this.buildLearningResult(lessonBundleId, userId),
    );
  }

  private buildLearningSummaryPrompt(result: {
    averageScore: number;
    averageSkillScores: Array<{ skill: string; score: number }>;
    deltaAverageScore: number | null;
  }): string {
    const averageGrammar =
      result.averageSkillScores.find((item) => item.skill === 'grammar')?.score ?? 0;
    const averageVocabulary =
      result.averageSkillScores.find((item) => item.skill === 'vocabulary')?.score ?? 0;
    return `
Bạn là giáo viên tiếng Anh. Hãy viết nhận xét tổng quan ngắn gọn cho học viên dựa trên điểm Learning.

Thông tin:
- averageScore: ${result.averageScore}
- averageGrammar: ${averageGrammar}
- averageVocabulary: ${averageVocabulary}
- deltaAverageScore: ${result.deltaAverageScore}

Yêu cầu:
- Viết bằng tiếng Việt (1-2 câu, dùng từ "bạn").
- Nhấn mạnh xu hướng tăng/giảm nếu có.
- Đưa 1 gợi ý cải thiện cụ thể.
`.trim();
  }

  async getLearningResultStream(
    lessonBundleId: number,
    userId: string,
    stream: {
      onEvaluation: (payload: Record<string, unknown>) => void;
      onCommentToken: (token: string) => void;
      onCommentDone: (payload: { comment: string; evaluation: Record<string, unknown> }) => void;
    },
  ) {
    const result = toIntDeep(await this.buildLearningResult(lessonBundleId, userId));
    stream.onEvaluation(result);
    // Mục 1 (2026-06-14): route Learning result đi qua stream này → chốt snapshot
    // tổng Home tại đây (Learning summary đã current từ per-utterance saves).
    await this.evaluationService.snapshotHomeTotal(userId).catch(() => undefined);

    const prompt = this.buildLearningSummaryPrompt({
      averageScore: result.averageScore,
      averageSkillScores: [
        {
          skill: 'vocabulary',
          score: result.averageSkillScores[1].score,
        },
        {
          skill: 'grammar',
          score: result.averageSkillScores[0].score,
        },
      ],
      deltaAverageScore: result.deltaAverageScore,
    });
    try {
      const comment = await this.openaiService.streamPrompt(prompt, {
        temperature: 0.2,
        max_completion_tokens: 200,
        onToken: stream.onCommentToken,
      });
      stream.onCommentDone({ comment, evaluation: result });
    } catch (err) {
      this.logger.error(
        `[LearningResult] OpenAI summary failed: ${err instanceof Error ? err.message : String(err)}`,
        err instanceof Error ? (err.stack ?? err.message) : String(err),
      );
      stream.onCommentDone({ comment: '', evaluation: result });
    }
  }

  async getSpeakResult(lessonBundleId: number, userId: string) {
    await this.advanceStreakOnTabFinish(userId); // Bug 2026-06-05 (streak)
    // Mục 1 + 2 (2026-06-14): xem màn Kết quả Speak = ranh giới phiên. Gọi TRỰC TIẾP
    // (lessons.service đã inject evaluationService — tin cậy hơn event): re-summarize
    // lesson Speak (Mục 2: PA TB cả buổi) RỒI chốt snapshot tổng Home (Mục 1: delta đúng).
    // lessonBundleId = speakId ở đây. Best-effort.
    await this.evaluationService.refreshLessonSummary(userId, lessonBundleId).catch(() => undefined);
    await this.evaluationService.snapshotHomeTotal(userId).catch(() => undefined);
    // const cacheKey = CacheKeyRegistry.lessonResultSpeak(userId, lessonBundleId);
    // return this.cacheService.remember(cacheKey, CacheTtlRegistry.lessonResult(), async () => {
    const bundle = await this.speakRepo.findOne({
      where: { id: lessonBundleId },
    });
    if (!bundle?.id) {
      throw new NotFoundException(`Lesson bundle not found: ${lessonBundleId}`);
    }

    const histories = await this.evalRepo
      .createQueryBuilder('h')
      .select([
        'h.id',
        'h.finalScore',
        'h.fluencyScore',
        'h.pronunciationScore',
        'h.prosodyScore',
        'h.completenessScore',
        'h.evaluationResult',
        'h.rawAssessmentResponse',
        'h.referenceText',
        'h.createdAt',
      ])
      .where('h.userId = :userId', { userId })
      .andWhere('h.lessonId = :lessonId', { lessonId: bundle.id })
      .andWhere('h.evaluationType = :type', { type: EvaluationTypeEnum.SPEAK })
      .orderBy('h.createdAt', 'DESC')
      .getMany();

    // Show THIS Speak session's averages and a delta vs the single
    // immediately-previous session (rows clustered by time-gap). First-time →
    // no previous → no delta. (was histories.slice(1) + an all-time average.)
    const { current: currentHistories, previous: previousHistories } =
      splitLatestSessions(histories);
    const averageFluency = this.avgBy(currentHistories, (h) => h.fluencyScore);
    const averageAccuracy = this.avgBy(currentHistories, (h) => h.pronunciationScore);
    const averageProsody = this.avgBy(currentHistories, (h) => h.prosodyScore);
    const averageComScore = this.avgBy(currentHistories, (h) => h.completenessScore);
    // Mục + (2026-06-14, user chốt): headline "Điểm trung bình" = TB CỦA 4 THẺ
    // hiển thị (fluency/pronunciation/prosody/completeness), KHÔNG dùng
    // avg(finalScore) (≈ chỉ điểm phát âm) như trước → khớp các thẻ user thấy.
    const averageScore = this.avg(
      [averageFluency, averageAccuracy, averageProsody, averageComScore],
      true,
    );
    // Previous session cũng tính TB-4-thẻ để delta nhất quán với headline mới.
    const previousAverageScore = this.avg(
      [
        this.avgBy(previousHistories, (h) => h.fluencyScore),
        this.avgBy(previousHistories, (h) => h.pronunciationScore),
        this.avgBy(previousHistories, (h) => h.prosodyScore),
        this.avgBy(previousHistories, (h) => h.completenessScore),
      ],
      true,
    );
    const hasPrevious = previousHistories.length > 0;
    const lowPronWords = currentHistories.map((h) => {
      const wordScores = this.extractWordScores(
        h.rawAssessmentResponse as PronunciationAssessmentResult | null | undefined,
      );
      return {
        referenceText: h.referenceText ?? null,
        pronunciationScore: typeof h.pronunciationScore === 'number' ? h.pronunciationScore : null,
        evaluationResult: wordScores,
      };
    });
    return {
      lessonBundleId,
      lessonId: bundle.id,
      averageScore,
      averageSkillScores: [
        { skill: 'fluency', score: averageFluency },
        { skill: 'pronunciation', score: averageAccuracy },
        { skill: 'prosody', score: averageProsody },
        { skill: 'communication', score: averageComScore },
      ],
      previousAverageScore: hasPrevious ? previousAverageScore : null,
      deltaAverageScore: hasPrevious ? averageScore - previousAverageScore : null,
      // deltaAverageScore: 11,
      lowPronWords,
    };
    // });
  }

  async getDemoResult(userId: string) {
    const cacheKey = CacheKeyRegistry.lessonResultDemo(userId);

    const histories = await this.evalRepo.find({
      where: {
        userId,
        evaluationType: EvaluationTypeEnum.DEMO,
      },
      order: { createdAt: 'DESC' },
    });

    this.logger.log(`[DemoResult] userId=${userId} fetchedHistories=${histories.length}`);

    const averageScore = this.avgBy(histories, (h) => h.finalScore);
    const averageFluency = this.avgBy(histories, (h) => h.fluencyScore);
    const averageAccuracy = this.avgBy(histories, (h) => h.pronunciationScore);
    const averageProsody = this.avgBy(histories, (h) => h.prosodyScore);
    const averageCom = this.avgBy(histories, (h) => h.completenessScore);

    const result = {
      lessonId: 0,
      averageScore,
      // Bug 2026-06-05 (Demo Learning): grammar is NOT scored in Demo, so do
      // NOT emit a `grammar` skill entry (it was always 0 → showed a bogus
      // "Grammar: 0" bar). FE renders one bar per array entry, so dropping the
      // entry is FE-impact=0 (no field/shape removed from the contract).
      averageSkillScores: [
        { skill: 'fluency', score: averageFluency },
        { skill: 'pronunciation', score: averageAccuracy },
        { skill: 'prosody', score: averageProsody },
        { skill: 'completenessScore', score: averageCom },
        { skill: 'communication', score: averageCom },
      ],
      // Bug 2026-06-05 (Demo Learning per-word popup): the demo `evaluation_result`
      // column is never written by the agent, so the popup's component scores +
      // per-word accuracy were blank. Rebuild the `evaluationResult` the iOS popup
      // expects ({words[], scores[], message}) from the already-persisted
      // `rawAssessmentResponse` (Azure per-word JSON) + the per-row Azure metrics.
      // Reuses `extractWordScores` (same helper as the main Learning result).
      // `message` (AI feedback sentence) is filled separately — see below.
      histories: histories.map((h) => {
        const words = this.extractWordScores(
          h.rawAssessmentResponse as PronunciationAssessmentResult | null,
        ).map((w) => ({ word: w.word, accuracy_score: w.accuracyScore }));
        // iOS keys (mapKeyToSkillType): pron_score/fluency_score/prosody_score/
        // comm_score. Grammar omitted (Bug 1 — not scored). The popup skips
        // `pron_score` for the component rows but it is harmless to include.
        const scores = [
          { key: 'pron_score', score: h.pronunciationScore ?? 0 },
          { key: 'fluency_score', score: h.fluencyScore ?? 0 },
          { key: 'prosody_score', score: h.prosodyScore ?? 0 },
          { key: 'comm_score', score: h.completenessScore ?? 0 },
        ];
        return {
          referenceText: h.referenceText || h.recognizedText || null,
          finalScore: h.finalScore ?? 0,
          evaluationResult: { words, scores, message: this.buildDemoWordFeedback(h) },
        };
      }),
      sentences: histories.length,
    };

    if (histories.length > 0) {
      await this.cacheService.set(cacheKey, result, CacheTtlRegistry.lessonResult());
      const deleted = await this.evalRepo.delete({
        userId,
        evaluationType: EvaluationTypeEnum.DEMO,
      });
      this.logger.log(
        `[DemoResult] userId=${userId} cached=true deletedRows=${deleted.affected ?? 0}`,
      );
    } else {
      this.logger.warn(`[DemoResult] userId=${userId} no-demo-history`);
    }

    return result;
  }

  private buildRoleplaySummaryPrompt(result: {
    averageScore: number;
    averageSkillScores: Array<{ skill: string; score: number }>;
    deltaAverageScore: number | null;
  }): string {
    const skillScore = (skill: string) =>
      result.averageSkillScores.find((item) => item.skill === skill)?.score ?? 0;

    return `
Bạn là giáo viên tiếng Anh. Hãy viết nhận xét tổng quan ngắn gọn cho học viên dựa trên điểm Roleplay.

Thông tin:
- averageScore: ${result.averageScore}
- fluency: ${skillScore('fluency')}
- pronunciation: ${skillScore('pronunciation')}
- prosody: ${skillScore('prosody')}
- grammar: ${skillScore('grammar')}
- communication: ${skillScore('communication')}
- deltaAverageScore: ${result.deltaAverageScore}

Yêu cầu:
- Viết bằng tiếng Việt (1-2 câu, dùng từ "bạn").
- Nhấn mạnh xu hướng tăng/giảm nếu có.
- Đưa 1 gợi ý cải thiện cụ thể.
`.trim();
  }

  async getRoleplayResult(lessonBundleId: number, userId: string) {
    await this.advanceStreakOnTabFinish(userId); // Bug 2026-06-05 (streak)
    // Bug 2026-06-13 (Home Giao tiếp = 0 sau khi xong roleplay LearnPath Tab 3):
    // agent ghi history_roleplay_livekit.summaryFeedback TRỰC TIẾP → updateLessonSummary
    // KHÔNG chạy → KHÔNG có dòng RolePlay trong lesson_evaluation_summaries → Home
    // communication per-level = 0. 2026-06-14: gọi TRỰC TIẾP (tin cậy hơn event) —
    // re-summarize lesson RolePlay (lessonBundleId = roleplayId) + chốt snapshot tổng Home.
    await this.evaluationService.refreshLessonSummary(userId, lessonBundleId).catch(() => undefined);
    await this.evaluationService.snapshotHomeTotal(userId).catch(() => undefined);
    // Bug 2026-06-14 (LearnPath Tab 3 KHÔNG "Done" dù xong 3 task + có điểm tổng kết —
    // phải thoát vào lại roleplay 2 lần mới Done): agent ghi history_roleplay_livekit
    // completionStatus=true TRỰC TIẾP (bypass backend) → cache learning:list KHÔNG bị
    // xoá → getLessonSummaries đọc cache stale → Home/Tab3 chưa Done. Chỉ khi vào lại
    // (chat-roleplay-livekit getProgress/getHistory) mới invalidateLearning. Xoá cache
    // learning NGAY tại choke-point màn Kết quả (FE chạm SAU khi agent đã persist) →
    // Home phản ánh Done LIỀN. Mirror fix bottombar resultLesson (§6 2026-06-12 1b).
    await this.cacheInvalidation.invalidateLearning(userId).catch(() => undefined);
    const cacheKey = CacheKeyRegistry.lessonResultRoleplay(userId, lessonBundleId);
    return this.cacheService.remember(cacheKey, CacheTtlRegistry.lessonResult(), async () => {
      const bundle = await this.roleplayRepo.findOne({
        where: { id: lessonBundleId },
      });
      if (!bundle.id) {
        throw new NotFoundException(`Lesson bundle not found: ${lessonBundleId}`);
      }

      const histories = await this.evalRepo.find({
        where: {
          userId,
          lessonId: bundle.id,
          evaluationType: EvaluationTypeEnum.ROLEPLAY,
        },
        order: { createdAt: 'DESC' },
      });

      // Show THIS RolePlay session's averages and a delta vs the single
      // immediately-previous session (rows clustered by time-gap). First-time →
      // no previous → no delta. (was histories.slice(1) + an all-time average.)
      const { current: currentHistories, previous: previousHistories } =
        splitLatestSessions(histories);

      // The LiveKit RolePlay agent persists its holistic per-session scores into
      // history_roleplay_livekit.summaryFeedback (comm/grammar/vocab 0-100). The
      // per-utterance evaluation_histories rows it writes carry Azure
      // pronunciation metrics but NO gpt_eval block, so the old
      // getGptNumber('grammar_score') path always yields 0. Fetch the persisted
      // summary up-front and prefer its grammar_score, falling back to the
      // gpt_eval average only for legacy sessions.
      const latestHistory = await this.roleplayHistoryRepo.findOne({
        where: { userId, roleplayId: bundle.id },
        order: { updatedAt: 'DESC' },
      });
      const feedback = (latestHistory?.summaryFeedback ?? null) as Record<string, unknown> | null;

      const averageScore = this.avgBy(currentHistories, (h) => h.finalScore);
      const averageFluency = this.avgBy(currentHistories, (h) => h.fluencyScore);
      const averageAccuracy = this.avgBy(currentHistories, (h) => h.pronunciationScore);
      const averageProsody = this.avgBy(currentHistories, (h) => h.prosodyScore);
      const feedbackGrammar = this.getFeedbackScore(feedback, 'grammar_score');
      const averageGrammar =
        feedbackGrammar ??
        this.avgBy(currentHistories, (h) => this.getGptNumber(h, 'grammar_score'), true);
      const averageCom = this.avgBy(currentHistories, (h) => h.completenessScore);

      const previousAverageScore = this.avgBy(previousHistories, (h) => h.finalScore);
      const hasPrevious = previousHistories.length > 0;

      const result = {
        lessonBundleId,
        lessonId: bundle.id,
        averageScore,
        averageSkillScores: [
          { skill: 'fluency', score: averageFluency },
          { skill: 'pronunciation', score: averageAccuracy },
          { skill: 'prosody', score: averageProsody },
          { skill: 'grammar', score: averageGrammar },
          { skill: 'communication', score: averageCom },
        ],
        previousAverageScore: hasPrevious ? previousAverageScore : null,
        deltaAverageScore: hasPrevious ? averageScore - previousAverageScore : null,
        histories: currentHistories.map((h) => ({
          id: h.id,
          finalScore: h.finalScore ?? 0,
          createdAt: h.createdAt,
        })),
      };

      // Prefer the feedback the RolePlay agent already generated during the
      // live session (persisted in history_roleplay_livekit.summaryFeedback,
      // fetched above). It has full-conversation context and costs NO extra LLM
      // call. The old OpenAI-generated comment is only a fallback for legacy
      // sessions completed before feedback persistence existed.
      const persistedComment = this.composeRoleplayComment(feedback);
      if (persistedComment) {
        return { ...result, comment: persistedComment, feedback };
      }

      const prompt = this.buildRoleplaySummaryPrompt({
        averageScore: result.averageScore,
        averageSkillScores: result.averageSkillScores,
        deltaAverageScore: result.deltaAverageScore,
      });

      try {
        const comment = await this.openaiService.callPrompt(prompt, {
          temperature: 0.2,
          max_completion_tokens: 200,
        });
        return { ...result, comment, feedback };
      } catch (err) {
        this.logger.error(
          `[RoleplayResult] OpenAI summary failed: ${err instanceof Error ? err.message : String(err)}`,
          err instanceof Error ? (err.stack ?? err.message) : String(err),
        );
        return { ...result, comment: '', feedback };
      }
    });
  }

  /**
   * Build the Result-screen feedback paragraph from the agent's persisted
   * summary (highlights + suggestions, already in the learner's native
   * language). Returns '' when there is nothing usable so the caller can fall
   * back to the OpenAI-generated comment.
   */
  private composeRoleplayComment(feedback: Record<string, unknown> | null): string {
    if (!feedback) return '';
    const toLines = (value: unknown): string[] =>
      Array.isArray(value)
        ? value.map((v) => String(v ?? '').trim()).filter((v) => v.length > 0)
        : [];
    const parts = [...toLines(feedback.highlights), ...toLines(feedback.suggestions)];
    return parts.join(' ').trim();
  }

  async getOverallResult(lessonBundleId: number, userId: string) {
    const cacheKey = CacheKeyRegistry.lessonResultOverall(userId, lessonBundleId);
    return this.cacheService.remember(cacheKey, CacheTtlRegistry.lessonResult(), async () => {
      const bundle = await this.bundleRepo.findOne({
        where: { id: lessonBundleId },
        select: ['id', 'learningLessonId', 'roleplayId', 'speakId'], // thêm speakId
      });
      if (!bundle?.learningLessonId) {
        throw new NotFoundException(`Lesson bundle not found: ${lessonBundleId}`);
      }

      // Bug 2026-06-13 + 2026-06-14: re-summarize lesson RolePlay (Home comm) + chốt
      // snapshot tổng Home (delta). Gọi TRỰC TIẾP (tin cậy hơn event). Best-effort.
      if (bundle.roleplayId) {
        await this.evaluationService
          .refreshLessonSummary(userId, bundle.roleplayId)
          .catch(() => undefined);
      }
      await this.evaluationService.snapshotHomeTotal(userId).catch(() => undefined);
      // Bug 2026-06-14: agent ghi completion TRỰC TIẾP → cache learning:list stale →
      // lesson Home không "Done". Xoá cache learning tại màn Kết quả tổng (cùng họ
      // getRoleplayResult ở trên). Best-effort.
      await this.cacheInvalidation.invalidateLearning(userId).catch(() => undefined);

      const allHistories = await this.evalRepo
        .createQueryBuilder('h')
        .select([
          'h.id',
          'h.evaluationType',
          'h.finalScore',
          'h.fluencyScore',
          'h.pronunciationScore',
          'h.prosodyScore',
          'h.evaluationResult',
          'h.referenceText',
          'h.recognizedText',
          'h.createdAt',
        ])
        .where('h.userId = :userId', { userId })
        .andWhere(
          `(
      (h.evaluationType = :learning AND h.lessonId = :learningLessonId)
      OR (h.evaluationType = :speak AND h.lessonId = :speakId)
      OR (h.evaluationType = :roleplay AND h.lessonId = :roleplayId)
    )`,
          {
            learning: EvaluationTypeEnum.LEARNING,
            speak: EvaluationTypeEnum.SPEAK,
            roleplay: EvaluationTypeEnum.ROLEPLAY,
            learningLessonId: bundle.learningLessonId,
            speakId: bundle.speakId ?? 0,
            roleplayId: bundle.roleplayId ?? 0,
          },
        )
        .orderBy('h.createdAt', 'DESC')
        .getMany();

      // The overall screen combines THIS practice session of each tab and a
      // delta vs the single immediately-previous session. Each tab is practised
      // at a different time, so cluster sessions PER TAB (not across tabs) — a
      // learning run done yesterday must not be mistaken for "previous roleplay".
      // First-time in a tab → that tab has no previous → no delta there.
      // (was allHistories.slice(1), which only dropped the single newest row.)
      const learningSplit = splitLatestSessions(
        allHistories.filter((h) => h.evaluationType === EvaluationTypeEnum.LEARNING),
      );
      const speakSplit = splitLatestSessions(
        allHistories.filter((h) => h.evaluationType === EvaluationTypeEnum.SPEAK),
      );
      const roleplaySplit = splitLatestSessions(
        allHistories.filter((h) => h.evaluationType === EvaluationTypeEnum.ROLEPLAY),
      );

      // Union of the current / previous sessions across all tabs — used for the
      // blended skill averages (fluency/pronunciation/grammar/comm/vocab) below.
      const currentHistories = [
        ...learningSplit.current,
        ...speakSplit.current,
        ...roleplaySplit.current,
      ];
      const previousHistories = [
        ...learningSplit.previous,
        ...speakSplit.previous,
        ...roleplaySplit.previous,
      ];

      const learningAvg = this.avg(learningSplit.current.map((h) => h.finalScore));
      const speakAvg = this.avg(speakSplit.current.map((h) => h.finalScore));
      const roleplayAvg = this.avg(roleplaySplit.current.map((h) => h.finalScore));

      const previousLearningAvg = this.avg(learningSplit.previous.map((h) => h.finalScore));
      const previousSpeakAvg = this.avg(speakSplit.previous.map((h) => h.finalScore));
      const previousRoleplayAvg = this.avg(roleplaySplit.previous.map((h) => h.finalScore));

      const vocabCompleted = await this.learningHistoryRepo
        .createQueryBuilder('h')
        .innerJoin(UserProgressHistory, 'p', 'p.id = h.userProgressHistoryId')
        .innerJoin(Step, 's', 's.id = h.step')
        .where('p.userId = :userId', { userId })
        .andWhere('p.lessonId = :lessonId', { lessonId: bundle.learningLessonId })
        .andWhere('h.userType = :userType', { userType: UserType.AI })
        .andWhere('h.isCorrect = :isCorrect', { isCorrect: true })
        .andWhere('h.attemptNumber <= :attempt', { attempt: 3 })
        .andWhere('s.type = :type', { type: StepType.VOCABULARY })
        .select('COUNT(DISTINCT h.step)', 'cnt')
        .getRawOne<{ cnt: string }>();

      const roleplayId = bundle.roleplayId ?? 0;
      const roleplayTasksRaw = await this.roleplayHistoryRepo
        .createQueryBuilder('h')
        .select('COALESCE(MAX(cardinality(h.tasks)), 0)', 'max')
        .where('h.userId = :userId', { userId })
        .andWhere('h.roleplayId = :roleplayId', { roleplayId })
        .getRawOne<{ max: string }>();
      const totalTasksCompleted = Number(roleplayTasksRaw?.max ?? 0);

      const lessonSummary = await this.lessonSummaryRepo.findOne({
        where: { userId, lessonId: bundle.learningLessonId },
        select: ['completionPercentage'],
      });

      const averageTabScore = this.avg([learningAvg, speakAvg, roleplayAvg], true);
      const previousAverageTabScore = this.avg(
        [previousLearningAvg, previousSpeakAvg, previousRoleplayAvg],
        true,
      );
      // 2026-06-12 fix (Overall result screen: grammar/comm/vocab = 0): the
      // LiveKit RolePlay agent persists holistic comm/grammar/vocab scores into
      // history_roleplay_livekit.summaryFeedback but NEVER writes a gpt_eval
      // block on the per-utterance evaluation_histories rows it creates (same
      // root cause already fixed for getRoleplayResult on 2026-06-03). So the
      // getGptNumber('grammar_score'/'comm_score'/'vocab_score') path averages
      // over all-zero rows → 0. Prefer the persisted summaryFeedback (latest
      // roleplay session for this bundle), falling back to the gpt_eval average
      // only for legacy sessions. Fluency/pronunciation stay as-is (Azure cols).
      const overallRpHistory = bundle.roleplayId
        ? await this.roleplayHistoryRepo.findOne({
            where: { userId, roleplayId: bundle.roleplayId },
            order: { updatedAt: 'DESC' },
          })
        : null;
      const overallFeedback = (overallRpHistory?.summaryFeedback ?? null) as Record<
        string,
        unknown
      > | null;
      const feedbackGrammar = this.getFeedbackScore(overallFeedback, 'grammar_score');
      const feedbackComm = this.getFeedbackScore(overallFeedback, 'comm_score');
      const feedbackVocab = this.getFeedbackScore(overallFeedback, 'vocab_score');

      const averageFluency = this.avg(currentHistories.map((h) => h.fluencyScore));
      const averagePronunciation = this.avg(currentHistories.map((h) => h.pronunciationScore));
      const averageGrammar =
        feedbackGrammar ??
        this.avg(
          currentHistories.map((h) => this.getGptNumber(h, 'grammar_score')),
          true,
        );
      const averageCom =
        feedbackComm ??
        this.avg(
          currentHistories.map((h) => this.getGptNumber(h, 'comm_score')),
          true,
        );
      const averageVocabulary =
        feedbackVocab ??
        this.avg(
          currentHistories.map((h) => this.getGptNumber(h, 'vocab_score')),
          true,
        );

      const previousAverageFluency = this.avg(previousHistories.map((h) => h.fluencyScore));
      const previousAveragePronunciation = this.avg(
        previousHistories.map((h) => h.pronunciationScore),
      );
      // When the current value comes from summaryFeedback (single latest
      // session, no reliable per-session-previous snapshot), mirror it into the
      // previous value so delta = 0 instead of a misleading +score vs the
      // all-zero gpt_eval baseline. Fluency/pronunciation keep real deltas.
      const previousAverageGrammar =
        feedbackGrammar ??
        this.avg(
          previousHistories.map((h) => this.getGptNumber(h, 'grammar_score')),
          true,
        );
      const previousAverageCom =
        feedbackComm ??
        this.avg(
          previousHistories.map((h) => this.getGptNumber(h, 'comm_score')),
          true,
        );
      const previousAverageVocabulary =
        feedbackVocab ??
        this.avg(
          previousHistories.map((h) => this.getGptNumber(h, 'vocab_score')),
          true,
        );

      // Bug 2026-06-22 (delta = full score ở lesson học lần đầu): "previous session" có thể là cluster
      // bước vocab/grammar (final_score=NULL → avg 0), KHÔNG phải lần học trước THẬT (splitLatestSessions
      // gom theo time-gap nên tách phase vocab khỏi phase speak). Chỉ coi là có-previous khi previous CÓ
      // điểm thật (>0); nếu không → delta = current − 0 = full score (sai). Lesson 1-3 (0 null) không dính.
      const hasPrevious = previousHistories.length > 0 && previousAverageTabScore > 0;

      return {
        lessonBundleId,
        lessonId: bundle.learningLessonId,
        averageTabScore,
        averageSkillScores: [
          { skill: 'fluency', score: averageFluency },
          { skill: 'pronunciation', score: averagePronunciation },
          { skill: 'grammar', score: averageGrammar },
          { skill: 'communication', score: averageCom },
          { skill: 'vocabulary', score: averageVocabulary },
        ],
        previousAverageTabScore: hasPrevious ? previousAverageTabScore : null,
        previousSkillScores: hasPrevious
          ? [
              { skill: 'fluency', score: previousAverageFluency },
              { skill: 'pronunciation', score: previousAveragePronunciation },
              { skill: 'grammar', score: previousAverageGrammar },
              { skill: 'communication', score: previousAverageCom },
              { skill: 'vocabulary', score: previousAverageVocabulary },
            ]
          : null,
        deltaAverageTabScore: hasPrevious ? averageTabScore - previousAverageTabScore : null,
        // deltaAverageTabScore: 11,
        deltaSkillScores: hasPrevious
          ? [
              { skill: 'fluency', score: averageFluency - previousAverageFluency },
              {
                skill: 'pronunciation',
                score: averagePronunciation - previousAveragePronunciation,
              },
              { skill: 'grammar', score: averageGrammar - previousAverageGrammar },
              { skill: 'communication', score: averageCom - previousAverageCom },
              { skill: 'vocabulary', score: averageVocabulary - previousAverageVocabulary },
            ]
          : null,
        tabAverages: [
          { evaluationType: EvaluationTypeEnum.LEARNING, finalScore: learningAvg },
          { evaluationType: EvaluationTypeEnum.SPEAK, finalScore: speakAvg },
          { evaluationType: EvaluationTypeEnum.ROLEPLAY, finalScore: roleplayAvg },
        ],
        totalVocabularyCompleted: Number(vocabCompleted?.cnt ?? 0),
        totalTasksCompleted,
        completionPercentage: lessonSummary?.completionPercentage ?? 0,
      };
    });
  }

  private buildOverallSummaryPrompt(result: {
    averageTabScore: number;
    averageSkillScores: Array<{ skill: string; score: number }>;
    previousAverageTabScore: number | null;
    previousSkillScores: Array<{ skill: string; score: number }> | null;
    deltaAverageTabScore: number | null;
    deltaSkillScores: Array<{ skill: string; score: number }> | null;
    tabAverages: Array<{ evaluationType: EvaluationTypeEnum; finalScore: number }>;
    totalVocabularyCompleted: number;
    totalTasksCompleted: number;
    completionPercentage: number;
  }): string {
    const skillScore = (skill: string) =>
      result.averageSkillScores.find((item) => item.skill === skill)?.score ?? 0;
    const previousSkillScore = (skill: string) =>
      result.previousSkillScores?.find((item) => item.skill === skill)?.score ?? null;
    const deltaSkillScore = (skill: string) =>
      result.deltaSkillScores?.find((item) => item.skill === skill)?.score ?? null;
    const tabScore = (type: EvaluationTypeEnum) =>
      result.tabAverages.find((item) => item.evaluationType === type)?.finalScore ?? 0;

    return `
Bạn là giáo viên tiếng Anh. Hãy viết nhận xét tổng quan ngắn gọn cho học viên dựa trên kết quả toàn bộ lesson.

Thông tin:
- averageTabScore: ${result.averageTabScore}
- previousAverageTabScore: ${result.previousAverageTabScore}
- deltaAverageTabScore: ${result.deltaAverageTabScore}
- learningScore: ${tabScore(EvaluationTypeEnum.LEARNING)}
- speakScore: ${tabScore(EvaluationTypeEnum.SPEAK)}
- roleplayScore: ${tabScore(EvaluationTypeEnum.ROLEPLAY)}
- fluency: ${skillScore('fluency')} | previous: ${previousSkillScore('fluency')} | delta: ${deltaSkillScore('fluency')}
- pronunciation: ${skillScore('pronunciation')} | previous: ${previousSkillScore('pronunciation')} | delta: ${deltaSkillScore('pronunciation')}
- grammar: ${skillScore('grammar')} | previous: ${previousSkillScore('grammar')} | delta: ${deltaSkillScore('grammar')}
- communication: ${skillScore('communication')} | previous: ${previousSkillScore('communication')} | delta: ${deltaSkillScore('communication')}
- vocabulary: ${skillScore('vocabulary')} | previous: ${previousSkillScore('vocabulary')} | delta: ${deltaSkillScore('vocabulary')}
- totalVocabularyCompleted: ${result.totalVocabularyCompleted}
- totalTasksCompleted: ${result.totalTasksCompleted}
- completionPercentage: ${result.completionPercentage}

Yêu cầu:
- Viết bằng tiếng Việt (1-2 câu, dùng từ "bạn").
- Nhận xét điểm mạnh và điểm cần cải thiện rõ ràng.
- Nếu có delta, nhấn mạnh xu hướng tăng/giảm đáng chú ý.
- Đưa 1 gợi ý luyện tập cụ thể cho bước tiếp theo.
`.trim();
  }

  async getOverallResultStream(
    lessonBundleId: number,
    userId: string,
    stream: {
      onEvaluation: (payload: Record<string, unknown>) => void;
      onCommentToken: (token: string) => void;
      onCommentDone: (payload: { comment: string; evaluation: Record<string, unknown> }) => void;
    },
  ) {
    const result = toIntDeep(await this.getOverallResult(lessonBundleId, userId)) as Record<
      string,
      unknown
    >;

    const completionPercentage = Number(result?.completionPercentage ?? 0);
    if (completionPercentage === 100) {
      // ✅ Over-grant fix: the Overall result screen is (re)opened many times, so
      // the unkeyed applyBySource granted +20 on every open. Key the grant by the
      // current completion attempt — exactly-once per attempt, but a full reset
      // bumps `attempt` (see resetLesson) so finishing all 3 tabs again re-grants.
      const summary = await this.lessonSummaryRepo.findOne({
        where: { userId, lessonId: lessonBundleId },
      });
      const attempt = summary?.attempt ?? 1;
      await this.coinService.applyBySourceOnce(
        userId,
        CoinTransactionSource.COMPLETE_ALL_TABS,
        `complete_all_tabs:${userId}:${lessonBundleId}:a${attempt}`,
      );
    }

    stream.onEvaluation(result);

    const prompt = this.buildOverallSummaryPrompt(
      result as unknown as Parameters<typeof this.buildOverallSummaryPrompt>[0],
    );
    try {
      const comment = await this.openaiService.streamPrompt(prompt, {
        temperature: 0.2,
        max_completion_tokens: 220,
        onToken: stream.onCommentToken,
      });
      stream.onCommentDone({ comment, evaluation: result });
    } catch (err) {
      this.logger.error(
        `[OverallResult] OpenAI summary failed: ${err instanceof Error ? err.message : String(err)}`,
        err instanceof Error ? (err.stack ?? err.message) : String(err),
      );
      stream.onCommentDone({ comment: '', evaluation: result });
    }
  }
}
