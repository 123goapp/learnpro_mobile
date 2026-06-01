import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import {
  UserProgressLearningLessonHistory,
  UserType,
} from '../entities/history-progress-learning-lesson.entity';
import { UserProgressHistory } from '../entities/history-progress-learning.entity';
import { structUserIntent } from '../const/struct-user-intent.const';
import { modelOpenAI } from '@configs/configs.constants';
import { CacheService, StepMetadata, StepType } from 'src/common/cache/cache.service';
import { LessonHistoryService } from './lesson-history.service';
import { OpenAIService } from '@modules/openai/services/openai.service';

export interface UserIntent {
  intent: 'attempt' | 'off_topic' | 'revisit' | 'skip_req' | 'clarify' | 'null';
  quality?: 'correct' | 'incorrect' | 'null';
  word?: string;
  targetStepType?: 'vocabulary' | 'blank' | 'grammar' | 'conversation';
  isCorrect?: boolean;
}

@Injectable()
export class HistoriesLearningPathService {
  private logger = new Logger(HistoriesLearningPathService.name);

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    @InjectRepository(UserProgressHistory)
    private userProgressHistoriesRepo: Repository<UserProgressHistory>,
    @InjectRepository(UserProgressLearningLessonHistory)
    private messageRepo: Repository<UserProgressLearningLessonHistory>,
    private readonly redisService: CacheService,
    private readonly lessonHistoryService: LessonHistoryService,
    private readonly openaiService: OpenAIService,
  ) {}

  async getProgressHistories(userId: string, lessonId: number) {
    return this.userProgressHistoriesRepo
      .createQueryBuilder('uph')
      .where('uph.userId= :userId', { userId })
      .andWhere('uph.lessonId= :lessonId', { lessonId })
      .orderBy('uph.updatedAt', 'DESC')
      .getOne();
  }

  private async countAttemptWithType(
    lessonId: number,
    userId: string,
    type: StepType,
    word: string,
  ) {
    if (type === StepType.CONVERSATION) {
      await this.redisService.incrementConversationAttemptCount(lessonId, userId, type);
    }

    await this.redisService.incrementVocabularyAttemptCount(lessonId, userId, type, word);
  }

  async createProgressHistory(userId: string, lessonId: number) {
    const progress = await this.getProgressHistories(userId, lessonId);

    this.logger.debug(`Progress history: ${JSON.stringify(progress)}`);
    if (!progress) {
      const progressHistory = await this.dataSource.transaction(async (manager) => {
        return manager.getRepository(UserProgressHistory).save({
          userId,
          lessonId,
          status: true,
          blockTypeCurrent: null,
          stepCurrent: null,
          completedSteps: 0,
          totalSteps: 0,
          completionPercentage: 0,
        });
      });
      this.logger.debug(`Created new progress history: ${JSON.stringify(progressHistory)}`);
      return progressHistory;
    }

    return progress;
  }

  async getMessageHistories(progressId: number) {
    return this.messageRepo
      .createQueryBuilder('upllh')
      .where('upllh.userProgressHistoryId= :userProgressHistoryId', {
        userProgressHistoryId: progressId,
      })
      .orderBy('upllh.sequence', 'DESC')
      .getMany();
  }

  async getMessageProgressById(progressId: number) {
    return this.messageRepo
      .createQueryBuilder('upllh')
      .where('upllh.id = :id', {
        id: progressId,
      })
      .getOne();
  }

  async createMessageHistories(
    manager: EntityManager,
    progressId: number,
    task: string,
    inputUser?: string,
    responseAI?: string,
    metadata?: StepMetadata,
    voiceUrl?: string,
  ) {
    const timeTotal = Date.now();
    const repo = manager.getRepository(UserProgressLearningLessonHistory);

    let t0 = Date.now();
    const count = await repo.count({
      where: { userProgressHistoryId: progressId },
    });
    this.logger.log(`⏳ [Time] DB Count query: ${Date.now() - t0}ms`);
    let seq = count;

    const CONVERSATION_MAX_EXCHANGES = 6;
    let intentUser: UserIntent | null = null;
    let progressMessage = null;
    // ═══════════════════════════════════════
    // PHASE 1: USER MESSAGE
    // ═══════════════════════════════════════
    if (inputUser) {
      t0 = Date.now();

      intentUser = await this.detectAnalyticsUserMessage(
        inputUser,
        metadata?.stepType ?? StepType.VOCABULARY,
        [],
        task,
        metadata?.word ?? '',
        metadata?.lessonId ?? 0,
        metadata?.userId ?? '',
        metadata?.stepId ?? 0,
      );

      this.logger.log(`⏳ [Time] Intent detection: ${Date.now() - t0}ms`);
      this.logger.log(`🧠 Detected user intent: ${JSON.stringify(intentUser)}`);

      const words = await this.redisService.saveWordsOrStructureInLesson(metadata.lessonId);
      this.logger.log(`⏳ [Time] Redis saveWordsOrStructureInLesson: ${Date.now() - t0}ms`);
      this.logger.debug(`Words or Structure: ${JSON.stringify(words)}`);

      this.logger.log(`🧠 User intent detected: ${JSON.stringify(intentUser)}`);

      // skip_req → mark completed ngay (không cần AI nhận xét)
      if (intentUser?.intent === 'skip_req' && metadata?.stepId) {
        await this.markStepCompleted(manager, progressId, inputUser, metadata.stepId, metadata);
        this.logger.log(`⏭️ Step ${metadata.stepId} marked completed via skip_req`);
      }

      // revisit → unmark để học lại
      if (intentUser?.intent === 'revisit' && metadata?.stepId) {
        await this.redisService.invalidAttemptCount(
          metadata.lessonId,
          metadata.userId,
          intentUser.targetStepType as StepType,
          intentUser.word,
        );

        if (intentUser.targetStepType === 'conversation') {
          await this.redisService.invalidAttemptCountConversation(
            metadata.lessonId,
            metadata.userId,
            intentUser.targetStepType as StepType,
          );
        }

        await this.unmarkStepCompleted(
          metadata,
          manager,
          progressId,
          metadata.stepId,
          intentUser?.word,
          intentUser?.targetStepType,
        );
        this.logger.log(`🔁 Step ${metadata.stepId} unmarked for revisit word: ${intentUser.word}`);
      }

      // ─── KEY FIX: Lưu isCorrect vào Redis, KHÔNG set vào DB ngay ───
      // Chỉ lưu khi là normal answer attempt (không phải skip/revisit)
      if (intentUser?.isCorrect !== undefined && metadata?.stepId) {
        await this.redisService.setPendingCorrectness(
          metadata.lessonId,
          metadata.userId,
          metadata.stepId,
          intentUser.isCorrect,
        );
        this.logger.log(
          `📝 Pending correctness saved: stepId=${metadata.stepId}, isCorrect=${intentUser.isCorrect}`,
        );
      }

      await this.redisService.setUserIntentWith(metadata.lessonId, metadata.userId, intentUser);

      // Insert USER record — isCorrect = null, chưa confirm
      seq += 1;
      t0 = Date.now();
      const attemptCount = await this.redisService.incrementAttemptCount(
        progressId,
        metadata?.stepId,
      );
      progressMessage = await repo.save({
        userProgressHistoryId: progressId,
        text: inputUser,
        userType: UserType.USER,
        step: metadata?.stepId,
        isCorrect: null, // ← KHÔNG set true ngay, đợi AI nhận xét xong
        blockType: metadata?.blockType ?? undefined,
        word: metadata?.word && metadata.word.trim() !== '' ? metadata.word : null,
        sequence: seq,
        attemptNumber: attemptCount,
        voiceUrl: voiceUrl,
        detectedLanguage: metadata?.detectedLanguage,
      });

      this.logger.log(`⏳ [Time] DB Insert User Message: ${Date.now() - t0}ms`);
    }

    // ═══════════════════════════════════════
    // PHASE 2: AI RESPONSE
    // ═══════════════════════════════════════
    let isCorrectStepType: boolean | null = null;

    if (responseAI) {
      await this.countAttemptWithType(
        metadata.lessonId,
        metadata.userId,
        metadata.stepType,
        metadata.word,
      );

      if (metadata.userAction) {
        await this.redisService.cachedAIResponseWithStep(
          metadata.lessonId,
          metadata.userId,
          metadata.stepId,
          responseAI,
        );
      }

      // Lấy pending correctness đã detect từ phase USER
      const pendingCorrect = await this.redisService.getPendingCorrectness(
        metadata.lessonId,
        metadata.userId,
        metadata.stepId,
      );

      this.logger.log(`🔍 Pending correctness for stepId=${metadata.stepId}: ${pendingCorrect}`);

      if (metadata?.stepType === 'conversation') {
        const exchangeCount = await this.redisService.getAttemptConversationCount(
          metadata.lessonId,
          metadata.userId,
          metadata.stepType,
        );

        // LƯU Ý: Nếu exchangeCount được increment trước khi check,
        // thì khi AI trả lời lượt cuối, count sẽ là CONVERSATION_MAX_EXCHANGES (6)
        if (exchangeCount >= CONVERSATION_MAX_EXCHANGES) {
          isCorrectStepType = true;
          // Gọi hàm mark completed để kết thúc step conversation trên DB
          await this.markStepCompleted(manager, progressId, responseAI, metadata.stepId, metadata);
          this.logger.log(`✅ Conversation completed at turn ${exchangeCount}`);
        } else {
          isCorrectStepType = null;
        }
      } else if (
        metadata?.stepType &&
        pendingCorrect === true // ← CHỈ mark completed khi AI đã có response (tức là đã nhận xét)
      ) {
        this.logger.debug(`Xuong day chua: ${JSON.stringify(intentUser)}`);
        this.logger.debug(`Xuogn day chua pending: ${JSON.stringify(pendingCorrect)}`);

        isCorrectStepType = pendingCorrect;
        await this.markStepCompleted(manager, progressId, responseAI, metadata.stepId, metadata);
        this.logger.log(
          `✅ Step ${metadata.stepId} marked completed after AI response (word: ${metadata.word})`,
        );
      } else if (pendingCorrect === false) {
        isCorrectStepType = pendingCorrect;
        this.logger.log(`❌ Step ${metadata.stepId} answer was incorrect, not marking completed`);
      }

      // Clear pending sau khi đã xử lý
      if (metadata?.stepId) {
        await this.redisService.clearPendingCorrectness(
          metadata.lessonId,
          metadata.userId,
          metadata.stepId,
        );
      }

      // userAction = false → AI tự chạy, mark completed luôn
      if (metadata?.userAction === false && metadata?.stepId) {
        await this.markStepCompleted(manager, progressId, responseAI, metadata.stepId, metadata);
      }

      t0 = Date.now();
      const currentStep = await this.redisService.getCacheStep(metadata.stepId);
      this.logger.log(`⏳ [Time] Redis getCacheStep: ${Date.now() - t0}ms`);

      seq += 1;
      t0 = Date.now();
      await repo.insert({
        userProgressHistoryId: progressId,
        text: responseAI,
        userType: UserType.AI,
        isCorrect: currentStep.userAction === true ? false : true,
        step: metadata?.stepId,
        blockType: metadata?.blockType ?? undefined,
        word: metadata?.word && metadata.word.trim() !== '' ? metadata.word : null,
        sequence: seq,
      });
    }

    // ═══════════════════════════════════════
    // UPDATE PROGRESS %
    // ═══════════════════════════════════════
    const progressRepo = manager.getRepository(UserProgressHistory);
    t0 = Date.now();
    const progress = await progressRepo.findOne({ where: { id: progressId } });
    this.logger.log(`⏳ [Time] DB progressRepo.findOne: ${Date.now() - t0}ms`);

    if (!progress) {
      throw new Error(`Progress ${progressId} not found`);
    }

    const incomingPercent = metadata?.progressPercentage ?? progress.completionPercentage;
    const newCompletion = Math.max(progress.completionPercentage ?? 0, incomingPercent);
    const newCompletionStatus = newCompletion === 100;

    progress.completionPercentage = newCompletion;
    progress.completionStatus = newCompletionStatus;
    progress.status = true;

    t0 = Date.now();
    await progressRepo.save(progress);
    if (metadata?.userId && metadata?.lessonId) {
      await this.lessonHistoryService.syncFromLearning(metadata.userId, metadata.lessonId);
    }
    this.logger.log(`⏳ [Time] DB progressRepo.save: ${Date.now() - t0}ms`);

    this.logger.log(`⏱️ [Total Time] createMessageHistories: ${Date.now() - timeTotal}ms`);
    return {
      isCorrect: isCorrectStepType,
      stepType: metadata.stepType,
      stepId: metadata.stepId,
      progressId: progressMessage ? progressMessage.id : null,
    };
  }

  private async markStepCompleted(
    manager: EntityManager,
    progressId: number,
    responseAI: string,
    stepId: number,
    metadata?: StepMetadata,
  ) {
    const repo = manager.getRepository(UserProgressLearningLessonHistory);

    const existingCompleted = await repo.findOne({
      where: {
        userProgressHistoryId: progressId,
        isCorrect: true,
        step: stepId,
      },
    });

    if (existingCompleted) return; // đã mark rồi, skip

    const count = await repo.count({
      where: { userProgressHistoryId: progressId },
    });

    await repo.insert({
      userProgressHistoryId: progressId,
      text: responseAI,
      userType: UserType.AI,
      isCorrect: true,
      step: stepId,
      // FIX: ép null nếu word là empty string (greeting step)
      word: metadata?.word && metadata.word.trim() !== '' ? metadata.word : null,
      sequence: count + 1,
    });
  }

  private async detectAnalyticsUserMessage(
    userInput: string,
    stepType: StepType,
    words: string[],
    task: string,
    targetWord: string,
    lessonId: number,
    userId: string,
    stepId: number,
  ): Promise<UserIntent | null> {
    try {
      // Strip surrounding quotes/newlines that confuse the model
      const cleanedInput = userInput.replace(/^[\s"'`]+|[\s"'`]+$/g, '').trim();
      const aiResponse = await this.redisService.getCachedAIResponseWithStep(
        lessonId,
        userId,
        stepId,
      );
      const promptDetectIntent = `
Teacher Question: "${aiResponse}"
Target: "${targetWord}"
Student Anwser: "${cleanedInput}"

INTENT (any language):
attempt   : student is trying to do the task in English
clarify   : confused, asking for explanation
skip_req  : wants to skip or move on
revisit   : wants to review something
off_topic : unrelated, no English attempt

QUALITY (only if intent=attempt, else "null"):
correct   : the response fulfils the task requirement
incorrect : the response does not fulfil the task requirement

CallBack (only if intent=revisit, else "null"):
revisitWord : It's a word students want to relearn.
Steptype: This is the part of the knowledge the learner wants to review, returning exactly one of the following options: "Vocabulary", "Grammar", "Conversation", "Blank", "Null"

Return the result in JSON format with 3 fields:
      "status" (one of the intents),
      "word" (the callback word if it's a revisit intent, otherwise null),
      "targetStepType" (the callback step type if it's a revisit intent, otherwise null), and "isCorrect" (boolean indicating correctness if intent is attempt, otherwise null). 
      `.trim();

      this.logger.debug(`Prompt for intent detection: ${promptDetectIntent}`);

      const raw = await Promise.race([
        this.openaiService.callPrompt(promptDetectIntent, {
          model: modelOpenAI.mmlModel || 'gpt-5-mini-2025-08-07',
          system: '',
          response_format: structUserIntent,
          temperature: 0,
          max_completion_tokens: 300,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('OpenAI timeout')), 15000),
        ),
      ]);

      this.logger.debug(`Response open AI: ${raw}`);
      this.logger.debug(`Raw intent detection result: ${raw}`);
      const result: UserIntent = JSON.parse(raw);
      return {
        intent: result.intent,
        word: result.word ?? undefined,
        targetStepType: result.targetStepType ?? undefined,
        isCorrect:
          stepType === StepType.GREETING
            ? true
            : result.quality === 'correct'
              ? true
              : result.quality === 'incorrect'
                ? false
                : undefined,
      };
    } catch (err) {
      this.logger.error(`Error detect: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }

  // Unmark tất cả steps của word đó thay vì chỉ 1
  private async unmarkStepCompleted(
    metadata: StepMetadata,
    manager: EntityManager,
    progressId: number,
    stepId: number,
    word?: string,
    targetStepType?: string,
  ) {
    const repo = manager.getRepository(UserProgressLearningLessonHistory);

    if (word && (targetStepType === StepType.BLANK || targetStepType === StepType.VOCABULARY)) {
      // Unmark TẤT CẢ records của word này, không chỉ 1
      const completedRecords = await repo.find({
        where: {
          userProgressHistoryId: progressId,
          isCorrect: true,
          word,
        },
      });

      if (completedRecords.length > 0) {
        await Promise.all(completedRecords.map((r) => repo.update(r.id, { isCorrect: false })));
        this.logger.log(
          `↩️ Unmarked ${completedRecords.length} records for word "${word}" — ready for revisit`,
        );
      }
    } else {
      const allSteps = await this.redisService.getAllStepsInLeson(metadata.lessonId);
      const stepIdsToUnmark = allSteps.filter((s) => s.type === targetStepType).map((s) => s.id);
      const completedRecord = await repo.findOne({
        where: {
          userProgressHistoryId: progressId,
          id: In(stepIdsToUnmark.length > 0 ? stepIdsToUnmark : [stepId]),
        },
      });

      if (completedRecord) {
        await repo.update(completedRecord.id, { isCorrect: false });
        this.logger.log(`↩️ Unmarked step ${stepId} — ready for revisit`);
      }
    }
  }
}
