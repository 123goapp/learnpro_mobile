import {
  UserProgressLearningLessonHistory,
  UserType,
} from '@modules/history/entities/history-progress-learning-lesson.entity';
import { UserIntent } from '@modules/history/services/histories-learning.service';
import { LearningLesson } from '@modules/learning/entities/lesson.entity';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { Profile } from '@modules/profile/entities/profile.entity';
import { Step, StepType } from '@modules/step/entities/step.entity';
import { User } from '@modules/user/entities/user.entity';
import { UserService } from '@modules/user/services/user.service';
import { CoinTransactionSource } from '@modules/coin/entities/coin-transaction.entity';
import { CoinService } from '@modules/coin/services/coin.service';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { explainLang, isEnglishOnly } from '@share/helpers/instruction.helper';
import { CachePromptLearnPathService } from 'src/common/cache/cache-prompt_LearnPath_Livekit.service';
import { CacheServiceLearning } from 'src/common/cache/cache.service_learning.service';
import { Level } from 'src/common/enums/level.enum';
import { Repository } from 'typeorm';
import {
  EvaluationContext,
  LessonContent,
  NextInstructionResponse,
  VocabTaskType,
} from '../interface/instruction.interface';
import { BuildPromptEvalutionsService } from './build-prompt-evalutions.service';

const CONVERSATION_MAX_EXCHANGES = 6;
export enum TYPE_VALUE_LESSON {
  DEFAULT = 'default',
  LESSON_ID = 'lesson_id',
}

@Injectable()
export class AgentInstructionService {
  constructor(
    @InjectRepository(UserProgressLearningLessonHistory)
    private readonly historyRepo: Repository<UserProgressLearningLessonHistory>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly userService: UserService,
    private readonly cacheService: CacheServiceLearning,
    private readonly buildPromptEvalutionsService: BuildPromptEvalutionsService,
    private readonly cachePromptLearnPathServive: CachePromptLearnPathService,
    private readonly logger: WinstonLoggerService,
    private readonly coinService: CoinService,
  ) {}

  private calcProgressPercent(completedIds: number[], totalSteps: number) {
    return totalSteps > 0 ? Math.min(Math.round((completedIds.length / totalSteps) * 100), 100) : 0;
  }

  /**
   * Bug 1: read the LEARN completion attempt for this user+lesson from
   * `lesson_history_summary.learnAttempt`. The summary row survives a LEARN reset
   * (which DELETEs user_progress_history), so this counter is the only durable
   * place to scope the +5 idempotency key per re-completion. `lessonId` here ==
   * `learningLessonId` == `lesson_history_summary.lessonId` == bundle id (verified
   * on live DB). Best-effort: any read failure defaults the attempt to 1 so the
   * coin-grant idempotency key stays well-formed and a DB hiccup never blocks the
   * instruction response.
   */
  private async getLearnAttempt(userId: string, lessonId: number): Promise<number> {
    try {
      const rows = await this.historyRepo.manager.query(
        'SELECT "learnAttempt" FROM "lesson_history_summary" WHERE "userId" = $1 AND "lessonId" = $2 LIMIT 1',
        [userId, lessonId],
      );
      const value = Number(rows?.[0]?.learnAttempt);
      return Number.isFinite(value) && value > 0 ? value : 1;
    } catch (err) {
      this.logger?.warn?.(
        `[LearnCoin] getLearnAttempt failed user=${userId} lesson=${lessonId}: ${
          (err as Error)?.message ?? err
        }`,
      );
      return 1;
    }
  }

  private sortFilteredSteps(blocks: LearningLesson[]) {
    const allSteps = blocks.flatMap((block) =>
      (block.steps ?? []).map((step, index) => ({ block, step, originalIndex: index })),
    );
    return allSteps;
  }

  private async completedWord(history: UserProgressLearningLessonHistory[]): Promise<string[]> {
    const stepIds = history
      .filter((h) => h.isCorrect === true && h.userType === UserType.USER)
      .map((h) => Number(h.step));

    const steps = await Promise.all(stepIds.map((id) => this.cacheService.getCacheStep(id)));

    const words = steps
      .filter((s) => s && (s.type === StepType.VOCABULARY || s.type === StepType.GRAMMAR))
      .map((s) => s.word_or_structure)
      .filter((w): w is string => typeof w === 'string' && w.trim().length > 0);

    const seen = new Set<string>();
    return words.filter((w) => (seen.has(w) ? false : (seen.add(w), true)));
  }

  async getAttempStep(lessonId: number, userId: string, step: Step): Promise<number> {
    if (step.type === StepType.CONVERSATION) {
      return await this.cacheService.getAttemptConversationCount(lessonId, userId, step.type);
    }

    return await this.cacheService.getVocabularyAttemptCount(
      lessonId,
      userId,
      step.type,
      step.word_or_structure,
    );
  }

  private async getCurrentTutorName(userId: string): Promise<string> {
    const selected = await this.userRepo.findOne({
      where: { id: userId },
      select: ['selectedCharacterId'],
    });

    if (!selected?.selectedCharacterId) return 'Emma';

    const owned = await this.userService.findOwnedCharacters(userId);
    const tutor = owned.data?.find((item) => item.characterId === selected.selectedCharacterId);
    return tutor?.character?.name?.trim() || 'Emma';
  }

  async getNextInstruction(
    userId: string,
    lessonId: number,
    progressId: number,
    userResponse: string,
    motherTongue: string = 'English',
    level: Level = 1,
    user?: Profile,
  ): Promise<NextInstructionResponse> {
    const typeLesson = await this.cacheService.getValueDefaultOrGetLesson();
    const tutorName = await this.getCurrentTutorName(userId);

    this.logger.log(`Type lessons : ${typeLesson}`);

    const blocks = await this.cacheService.getCachedLessonStructure(lessonId);

    const lesson = await this.cacheService.getCacheLesson(lessonId);
    const history = await this.historyRepo.find({
      where: { userProgressHistoryId: progressId },
      order: { sequence: 'ASC' },
    });

    const hasHistory = history.length > 0;
    const lessonContent = await this.extractLessonContent(blocks, lessonId);
    const filteredSteps = this.sortFilteredSteps(blocks);

    console.log('Filtered steps: ', filteredSteps);

    await this.cacheService.saveWordsOrStructureInLesson(lessonId, filteredSteps);

    const totalSteps = new Set(filteredSteps.map(({ step }) => Number(step.id))).size;

    const completedStepIdSet = new Set<number>(
      history.filter((h) => h.isCorrect === true).map((h) => Number(h.step)),
    );

    const completedStepIds = [...completedStepIdSet];
    const completedWords = await this.completedWord(history);

    const progressPercentage = this.calcProgressPercent(completedStepIds, totalSteps);

    const userIntent = await this.cacheService.getUserIntentWith(lessonId, userId);
    // ─────────────────────────────────────────────
    // HANDLE INTENT — điều hướng trước khi build prompt
    // ─────────────────────────────────────────────
    const next = filteredSteps.find(({ step }) => !completedStepIdSet.has(Number(step.id)));

    if (!next) {
      this.logger.log("Haven't any step and Completed Lesson");
      // ✅ Bug 3: grant the learn-completion reward exactly once per user+lesson.
      // The agent re-polls this endpoint after the lesson is already complete
      // (and the user can re-open/close the result screen), so without the
      // idempotency key the +5 reward was re-applied / drifted the balance.
      // Bug 1: attempt-scoped so a LEARN reset (which DELETEs user_progress_history)
      // + re-completion re-grants. `learnAttempt` lives on lesson_history_summary
      // (the bundle row survives reset) keyed by lessonId (== learningLessonId ==
      // bundleId). Defaults to 1 when no summary row exists yet.
      const learnAttempt = await this.getLearnAttempt(userId, lessonId);
      await this.coinService.applyBySourceOnce(
        userId,
        CoinTransactionSource.COMPLETE_LESSON_LEARN,
        `complete_learn:${userId}:${lessonId}:a${learnAttempt}`,
      );
      return {
        instruction: this.buildCompletedInstruction(
          lessonContent,
          motherTongue,
          lessonId,
          tutorName,
        ),
        taskInstruction: '',
        hasHistory,
        currentStep: { type: 'completed' },
        summary: {
          totalSteps,
          completedSteps: completedStepIds.length,
          completedWords,
          progressPercentage: 100,
        },
      };
    }

    const aiResponse = await this.cacheService.getCachedAIResponseWithStep(
      lessonId,
      userId,
      next.step.id,
    );
    // ─────────────────────────────────────────────
    // COMMON RESPONSE BUILDER
    // ─────────────────────────────────────────────
    const buildInstructionResponse = (
      step: Step,
      instructionObj: { prompt: string; task: string },
      subTaskOrder: number,
    ): NextInstructionResponse => ({
      instruction: instructionObj.prompt,
      taskInstruction: instructionObj.task,
      hasHistory,
      currentStep: {
        stepId: step.id!,
        blockId: block.id!,
        type: step.type,
        word: step.word_or_structure,
        isCompleted: false,
        subTaskOrder,
        userAction: step.userAction ?? false,
      },
      summary: {
        totalSteps,
        completedSteps: completedStepIds.length,
        completedWords,
        progressPercentage,
      },
    });

    const recentHistory = history.slice(-3);

    if (userIntent?.intent === 'clarify' && next) {
      const { step } = next;
      const attemptCount = await this.cacheService.getAttemptCount(progressId, step.id);

      const isFirstStepOfSection = attemptCount === 0;
      const instruction = await this.buildPromptForStep(
        step,
        aiResponse,
        userResponse,
        recentHistory,
        completedWords,
        completedStepIds.length,
        totalSteps,
        lesson?.title ?? '',
        lessonContent,
        motherTongue,
        level,
        lessonId,
        0,
        attemptCount,
        isFirstStepOfSection,
        userIntent,
        user, // ← inject intent
        tutorName,
      );

      return buildInstructionResponse(step, instruction, attemptCount);
    }

    if (userIntent?.intent === 'revisit' && userIntent.word) {
      const targetWord = userIntent.word;
      const targetStepType = (userIntent.targetStepType as StepType) || StepType.VOCABULARY;

      const countAttempt = await this.cacheService.getVocabularyAttemptCount(
        lessonId,
        userId,
        targetStepType,
        targetWord,
      );
      const countAttemptConversation = await this.cacheService.getAttemptConversationCount(
        lessonId,
        userId,
        targetStepType,
      );

      const revisitTarget =
        filteredSteps.find(
          ({ step }) =>
            step.word_or_structure === targetWord &&
            step.type === targetStepType &&
            !completedStepIdSet.has(Number(step.id)), // ← chỉ lấy step chưa done
        ) ??
        filteredSteps.find(
          ({ step }) =>
            step.word_or_structure === targetWord && !completedStepIdSet.has(Number(step.id)), // ← fallback không filter type
        );

      this.logger.log(`Revisit Target: ${revisitTarget}`);

      if (revisitTarget) {
        const { step } = revisitTarget;

        const instruction = await this.buildPromptForStep(
          step,
          aiResponse,
          userResponse,
          recentHistory,
          completedWords,
          completedStepIds.length,
          totalSteps,
          lesson?.title ?? '',
          lessonContent,
          motherTongue,
          level,
          lessonId,
          countAttemptConversation,
          countAttempt, // ← reset attemptCount về 0 vì đang revisit
          true, // ← isFirstStepOfSection = true để reset context
          userIntent, // ← inject intent
          user,
          tutorName,
        );

        return buildInstructionResponse(step, instruction, 0);
      }
    }

    const { block, step } = next;

    // ─────────────────────────────────────────────
    // subTaskOrder: lấy từ Redis attempt count (nguồn duy nhất)
    // attemptCount = số lần user đã gửi message cho step này
    // attempt 0 → subTask 1 (chưa ai làm gì), attempt 1 → subTask 2, ...
    // ─────────────────────────────────────────────
    // eslint-disable-next-line prefer-const
    let attemptCount = await this.getAttempStep(lessonId, userId, step);
    let countAttemptConversation;
    if (step.type === StepType.CONVERSATION) {
      countAttemptConversation = await this.cacheService.getAttemptConversationCount(
        lessonId,
        userId,
        StepType.CONVERSATION as StepType,
      );
    }
    // ─────────────────────────────────────────────
    // userAction: lấy thẳng từ DB (field có sẵn trong Step entity)
    // ─────────────────────────────────────────────
    const userAction = userIntent
      ? userIntent.isCorrect
        ? false
        : (step.userAction ?? false)
      : (step.userAction ?? false);

    console.log(JSON.stringify({ userIntent, userAction, stepUserAction: step.userAction }));
    // ─────────────────────────────────────────────
    // isFirstStepOfSection: attempt = 0 → chưa ai touch step này
    // ─────────────────────────────────────────────
    const isFirstStepOfSection = attemptCount === 0;

    this.logger.log(
      `stepType: ${step.type} | subTaskOrder: ${attemptCount} | userAction: ${userAction} | isFirstStep: ${isFirstStepOfSection} | countAttemptConversation: ${countAttemptConversation}`,
    );

    const instruction = await this.buildPromptForStep(
      step,
      aiResponse,
      userResponse,
      recentHistory,
      completedWords,
      completedStepIds.length,
      totalSteps,
      lesson?.title ?? '',
      lessonContent,
      motherTongue,
      level,
      lessonId,
      countAttemptConversation,
      attemptCount,
      isFirstStepOfSection,
      userIntent,
      user,
      tutorName,
    );

    const response = buildInstructionResponse(step, instruction, attemptCount);

    this.logger.log(`Instruction for step: ${response}`);

    return response;
  }

  private async extractLessonContent(
    blocks: LearningLesson[],
    lessonId: number,
  ): Promise<LessonContent> {
    return await this.cachePromptLearnPathServive.extractLessonContent(blocks, lessonId);
  }

  private async buildPromptForStep(
    step: Step,
    aiResponse: string,
    userResponse: string,
    recentHistory: UserProgressLearningLessonHistory[],
    completedWords: string[],
    completedSteps: number,
    totalSteps: number,
    lessonTitle: string,
    lessonContent: LessonContent,
    motherTongue: string,
    level: Level,
    lessonId: number,
    _conversationExchangeCount: number = 0,
    subTaskOrder: number = 0,
    isFirstStepOfSection = false,
    userIntent: UserIntent | null,
    user?: Profile,
    tutorName: string = 'Emma',
  ): Promise<{ prompt: string; task: string }> {
    const historyContext = this.buildHistoryContext(
      recentHistory,
      completedSteps,
      totalSteps,
      completedWords,
      step.word_or_structure,
      step.type,
      isFirstStepOfSection,
      tutorName,
    );
    const persona = await this.cachePromptLearnPathServive.cacheBuilderPromptBasePersona(
      motherTongue,
      user?.name ?? 'Student',
      user?.level ?? level,
    );

    switch (step.type) {
      case 'greeting':
        return await this.buildGreetingPrompt(
          aiResponse,
          userResponse,
          userIntent,
          persona,
          motherTongue,
          lessonId,
          subTaskOrder,
          step.type,
          lessonTitle,
          historyContext,
        );
      case 'vocabulary':
        return await this.buildVocabularyPrompt(
          aiResponse,
          userResponse,
          userIntent,
          step.word_or_structure,
          subTaskOrder,
          historyContext,
          persona,
          motherTongue,
          lessonId,
          step.type,
          lessonTitle,
        );
      case 'grammar':
        return await this.buildGrammarPrompt(
          aiResponse,
          userResponse,
          userIntent,
          step.word_or_structure,
          subTaskOrder,
          historyContext,
          persona,
          motherTongue,
          lessonId,
          isFirstStepOfSection,
          step.type,
          lessonContent,
          lessonTitle,
        );
      case 'blank':
        return await this.buildBlankPrompt(
          aiResponse,
          userResponse,
          userIntent,
          step.word_or_structure,
          historyContext,
          persona,
          motherTongue,
          lessonId,
          isFirstStepOfSection,
          step.type,
          lessonContent,
          lessonTitle,
        );
      default:
        return await this.buildVocabularyPrompt(
          aiResponse,
          userResponse,
          userIntent,
          step.word_or_structure,
          subTaskOrder,
          historyContext,
          persona,
          motherTongue,
          lessonId,
          step.type,
          lessonTitle,
        );
    }
  }

  private buildHistoryContext(
    recentHistory: UserProgressLearningLessonHistory[],
    completedSteps: number,
    totalSteps: number,
    completedWords: string[],
    currentWord?: string,
    currentStepType?: string,
    isFirstStepOfSection?: boolean,
    tutorName: string = 'Emma',
  ): string {
    if (isFirstStepOfSection) {
      return `
PROGRESS:
${completedSteps}/${totalSteps} steps completed.
${
  completedWords.length > 0
    ? `Words completed: ${completedWords.join(', ')}`
    : 'No words completed yet.'
}

⛔ NEW SECTION STARTING (${currentStepType}). Ignore all prior context. Begin fresh with "${currentWord}".
`;
    }

    if (recentHistory.length === 0) return '';

    let filteredHistory: typeof recentHistory = [];

    if (currentWord && currentWord.trim() !== '') {
      filteredHistory = recentHistory.filter((h) => h.word === currentWord);
    } else {
      filteredHistory = recentHistory.filter((h) => h.word == null || h.word.trim() === '');
    }

    if (filteredHistory.length === 0) {
      return `
PROGRESS:
${completedSteps}/${totalSteps} steps completed.
${
  completedWords.length > 0
    ? `Words completed: ${completedWords.join(', ')}`
    : 'No words completed yet.'
}

⛔ Brand new word: "${currentWord}". No prior context exists. Introduce "${currentWord}" now — do NOT reference any previous word.
`;
    }

    const lines = filteredHistory
      .map((h) => {
        const icon = h.userType === UserType.USER ? 'Student' : tutorName;
        return `${icon}: ${(h.text ?? '').substring(0, 100)}`;
      })
      .join('\n');

    return `
CONTEXTUAL MEMORY (FOR REFERENCE ONLY - DO NOT REPEAT):This section is strictly for tracking progress and user history. Do not include any of the following technical data, step counts, or previous word lists in your response.
RECENT HISTORY:
  Progress: ${completedSteps}/${totalSteps} steps completed.Words completed: ${
    completedWords.length > 0 ? completedWords.join(', ') : 'None'
  }.
TRANSCRIPT:${lines}
CURRENT FOCUS:You are strictly teaching the word "${currentWord}". Ignore previous words except for context.
`;
  }

  private async buildGreetingPrompt(
    aiResponse: string,
    userResponse: string,
    intent: UserIntent | null,
    persona: string,
    motherTongue: string,
    lessonId: number,
    subTaskOrder: number,
    stepType: StepType,
    lessonTitle?: string,
    historyContext?: string,
  ): Promise<{ prompt: string; task: string }> {
    const greetingMap: Record<number, string> = {
      0: await this.cachePromptLearnPathServive.cacheBuilderPromptStep0Greeting(
        lessonId,
        motherTongue,
        lessonTitle,
      ),
      1: await this.cachePromptLearnPathServive.cacheBuilderPromptStep1Greeting(
        lessonId,
        motherTongue,
        lessonTitle,
      ),
    };

    const evaluationBlock =
      subTaskOrder >= 2 && userResponse?.trim()
        ? this.buildEvaluationBlock(
            userResponse,
            motherTongue,
            stepType,
            {
              type: 'greeting',
              target: lessonTitle ?? "today's lesson",
              intent,
            },
            lessonTitle,
            aiResponse,
          )
        : '';

    const greetingTask = greetingMap[subTaskOrder] ?? greetingMap[1];

    return {
      prompt: `
          ${persona}
            ${
              subTaskOrder < 2
                ? greetingTask
                : `
              ${evaluationBlock}
            `
            }

        ${historyContext}
        `,
      task: greetingTask,
    };
  }

  private buildVocabularyPrompt(
    aiResponse: string,
    userResponse: string,
    intent: UserIntent | null,
    word: string,
    stepOrder: number,
    historyContext: string,
    persona: string,
    motherTongue: string,
    lessonId: number,
    stepType: StepType,
    lessonTitle?: string,
  ): { prompt: string; task: string } {
    const explain = explainLang(motherTongue, lessonId);
    const intentBlock = this.buildIntentContextBlock(
      intent?.intent ?? null,
      word,
      explain,
      lessonTitle,
      userResponse,
      aiResponse,
    );

    // const languagePolicy = isLowLevel
    //   ? [
    //     `LANGUAGE POLICY (Level: ${levelLabel}):`,
    //     `- Write entirely in ${explain}. Keep "${word}" in English.`,
    //     `- If any extra English is needed, provide a brief ${explain} translation in parentheses.`,
    //   ].join('\n')
    //   : [
    //     `LANGUAGE POLICY (Level: ${levelLabel}):`,
    //     `- Default to English. Add brief ${explain} support when it aids comprehension.`,
    //     `- Always keep "${word}" in English.`,
    //   ].join('\n');

    const subTaskMap: Record<number, string> = {
      0: `Before presenting content, open with 1 short natural transition sentence in ${motherTongue} — sets the stage for introducing the word "${word}" without greeting or repeating previous content.
Do NOT greet the student. Jump straight into the exercise.

Introduce the word "${word}" naturally in ${motherTongue}:
Meaning explain clearly what "${word}" means in everyday terms.
Usage when and how to use it in real life (not textbook rules).
Example 1 natural example sentence tied to the lesson theme "${lessonTitle}". Keep "${word}" in English as-is, followed by a ${motherTongue} translation of the full sentence.

- Max 3 - 4 sentences total and no more than 30 words.. One idea per sentence.
- No questions. Present only, then stop.`,
      1: [
        `PRACTICE: "${word}"`,
        this.buildVocabTask(word, 'production', explain, lessonTitle),
      ].join('\n\n'),
    };

    const subTask = subTaskMap[stepOrder] ?? subTaskMap[1];

    const evaluationBlock = userResponse?.trim()
      ? this.buildEvaluationBlock(
          userResponse,
          motherTongue,
          stepType,
          {
            type: 'vocabulary',
            target: word,
            intent,
          },
          lessonTitle,
          aiResponse,
        )
      : '';

    return {
      prompt: `
${persona}
${intentBlock}
${stepOrder >= 2 ? evaluationBlock : subTask}
  ----------------------
  ${historyContext}
  ----------------------
`,
      task: subTask,
    };
  }

  private buildVocabTask(
    word: string,
    taskType: VocabTaskType,
    explain: string,
    lessonTitle: string,
  ): string {
    switch (taskType) {
      case 'production':
        return `
Previously, you have finished introducing the word "${word}" to the learner. Next, start with a short, natural transition sentence in the learner’s native language ${explain} to set up the upcoming content, without greeting or repeating the previous information.

Do NOT greet the student. Jump straight into the exercise.

Randomly select exactly 1 of the 3 options below — each has equal chance of being chosen. Do not default to Option A.

All prompts must tie to the lesson theme "${lessonTitle}".

**Option A — Read aloud:**
Give 1 English example sentence with "${word}" in the context of "${lessonTitle}". Ask the student to read it back.

**Option B — Translate to English:**
Give 1 ${explain} sentence using the concept of "${word}" in a "${lessonTitle}" context. Ask the student to translate it into English using "${word}".

**Option C — Situational response:**
Describe a short real-life situation in ${explain} related to "${lessonTitle}" where "${word}" fits naturally. Ask the student to respond in English using "${word}".

---
- 1 option only. Do not combine or stack.
- The response must be limited to exactly 3 sentences and no more than 20 words.
- Keep "${word}" in English as-is.
- Ask — then stop and wait.`;
    }
  }

  private buildGrammarPrompt(
    aiResponse: string,
    userResponse: string,
    intent: UserIntent | null,
    structure: string,
    stepOrder: number,
    historyContext: string,
    persona: string,
    motherTongue: string,
    lessonId: number,
    isFirstStep: boolean = false,
    stepType: StepType,
    lessonContent?: LessonContent,
    lessonTittle?: string,
  ): { prompt: string; task: string } {
    const explain = explainLang(motherTongue, lessonId);
    const intentBlock = this.buildIntentContextBlock(
      intent?.intent ?? null,
      structure,
      explain,
      lessonTittle,
      userResponse,
      aiResponse,
    );
    const transitionIntro =
      isFirstStep && stepOrder === 0
        ? this.buildTransitionIntro('grammar', structure, explain, lessonContent!)
        : '';
    // const antiLeakRule = `⛔ Focus ONLY on "${structure}". Do NOT introduce any other grammar point.`;

    const evaluationBlock =
      userResponse?.trim() && stepOrder >= 1
        ? this.buildEvaluationBlock(
            userResponse,
            motherTongue,
            stepType,
            {
              type: 'grammar',
              target: structure,
              intent,
              expectedAnswer: `A correct sentence using the structure: ${structure}`,
            },
            lessonTittle,
            aiResponse,
          )
        : '';

    const subTaskMap: Record<number, string> = {
      0: `## STEP — GRAMMAR INTRODUCTION: "${structure}"
You have just completed the vocabulary and sentence patterns section, and next you will introduce the grammar content. Before presenting it, begin with a short, natural transition sentence in the learner’s native language (${motherTongue}) to set up what’s coming, without greeting or repeating previous content.
Introduce the grammar structure "${structure}" naturally in ${motherTongue}:
1. **Concept** — explain clearly what "${structure}" is and what it expresses in everyday terms.
2. **Formula** — present the structure pattern in 1 line (e.g. Subject + have + past participle).
3. **Real-life usage** — when and why people actually use it, tied to the lesson theme "${lessonTittle}".
4. **Example** — 1 natural example sentence in English using "${structure}", followed by a ${motherTongue} translation. Keep the structure in English as-is.

- Max 4–5 sentences total no more than 30 words. One idea per sentence.
- Tone: clear and encouraging — make it feel simple, not intimidating.
- No questions. Present only, then stop.`,

      1: `## STEP — GRAMMAR PRACTICE: "${structure}"
You have just completed providing examples for the target grammar, and next you will move on to practice. Before presenting it, begin with a short, natural transition sentence in the learner’s native language (${motherTongue}) to set up what’s coming, without greeting or repeating previous content.
Ask the student to write their own sentence using "${structure}", tied to the theme "${lessonTittle}".
Give 1 short structural hint to guide them (e.g. "I always... / She is... / We were...").
- Max 4–5 sentences total no more than 20 words. One idea per sentence.
- Tone: clear and encouraging — make it feel simple, not intimidating.
- No questions. Present only, then stop3
- Do NOT greet. Do not echo these instructions.
- Ask — then stop and wait for the student's response.`,
    };

    const subTask = subTaskMap[stepOrder] ?? subTaskMap[1];
    return {
      prompt: `
${persona}
${intentBlock}
${transitionIntro}
${
  stepOrder >= 2
    ? `
  ${evaluationBlock}
  `
    : subTask
}

  ----------------------
  ${historyContext}
  ----------------------
`,
      task: subTask,
    };
  }

  private buildBlankPrompt(
    aiResponse: string,
    userResponse: string,
    intent: UserIntent | null,
    word: string,
    historyContext: string,
    persona: string,
    motherTongue: string,
    lessonId: number,
    isFirstStep: boolean = false,
    stepType: StepType,
    lessonContent?: LessonContent,
    lessonTittle?: string,
  ): { prompt: string; task: string } {
    const explain = explainLang(motherTongue, lessonId);
    const intentBlock = this.buildIntentContextBlock(
      intent?.intent ?? null,
      word,
      explain,
      lessonTittle,
      userResponse,
      aiResponse,
    );
    const transitionIntro = isFirstStep
      ? this.buildTransitionIntro('blank', word, explain, lessonContent!)
      : '';

    const evaluationBlock = userResponse?.trim()
      ? this.buildEvaluationBlock(
          userResponse,
          motherTongue,
          stepType,
          {
            type: 'blank',
            target: word,
            intent,
            expectedAnswer: word,
          },
          lessonTittle,
          aiResponse,
        )
      : '';

    const presentTask = `## STEP — FILL IN THE BLANK: "${word}"
Before presenting content, open with 1 short natural transition sentence in ${motherTongue} — sets the stage for what's coming without greeting or repeating previous content.
Do NOT greet. Do not echo these instructions.
Give the student 1 fill-in-the-blank sentence in English related to "${lessonTittle}".
- The blank must be filled with "${word}" to complete correctly.
- Present the sentence clearly with "___" marking the blank.
- Follow with a ${motherTongue} translation of the full sentence so the student understands the context.
- Do not reveal "${word}" in the sentence or hint — the student must recall it themselves.
Example format:
 "**Question:** She bought a ___ at the market this morning."(${motherTongue} translation)
Ask the student to fill in the blank — then stop and wait.
- Max 2–3 sentences per response and no more than 30 words.
- If more content is needed, prioritize the most important point — cut the rest.`;

    const evaluateTask = `— FILL IN THE BLANK EVALUATION: "${word}"
${evaluationBlock}`;
    return {
      prompt: `
${persona}
${intentBlock}
${transitionIntro}
${
  isFirstStep
    ? presentTask
    : `
  ${evaluateTask}
  ----------------------
  ${historyContext}
  ----------------------
`
}
    `,
      task: presentTask,
    };
  }

  private buildConversationPrompt(
    aiResponse: string,
    userResponse: string,
    context: string,
    studentRole: string,
    teacherRole: string,
    historyContext: string,
    motherTongue: string,
    exchangeCount: number = 0,
    tutorName: string = 'Emma',
  ): { prompt: string; task: string } {
    const subTaskMap: Record<string, string> = {
      0: `— ROLE - PLAY INTRODUCTION

Do NOT greet.Do not echo these instructions.

** 1. Transition ** — 1 short natural sentence in ${motherTongue} leading into the role - play activity.

** 2. Scene setup ** — in ${motherTongue}, briefly describe:
    - The scenario: "${context}"
      - Roles: student is ** ${studentRole}**, ${tutorName} is ** ${teacherRole}**
        - Expectation: both sides speak in English, no pressure.

** 3. First line ** — immediately open the role - play as "${teacherRole}" in English:
    - 1 natural, easy - to - respond - to sentence that fits the scenario.
- End with a clear conversational cue so the student knows it's their turn.

Do all 3 in order.Then wait for the student's response.
      `,
      ...Object.fromEntries(
        Array.from({ length: CONVERSATION_MAX_EXCHANGES - 2 }, (_, i) => {
          const turn = i + 1;
          return [
            turn,
            `## STEP — ROLE-PLAY TURN ${turn}/${CONVERSATION_MAX_EXCHANGES - 2}

Do NOT greet. Do not echo these instructions.

Respond in character as "${teacherRole}" in English only:
- 1–2 sentences max and no more than 30 words. Move the scene forward naturally.
- End with a clear conversational cue for the student's next turn.
- Do not evaluate, correct, or comment on the student's response — stay fully in character.

Then wait for the student's response.

Ai tutor response: "${aiResponse}"
Student's response: "${userResponse}"
`,
          ];
        }),
      ),

      [CONVERSATION_MAX_EXCHANGES]: `— ROLE - PLAY WRAP UP(Final Turn)

Do NOT greet.Do not echo these instructions.

** 1. Close in character ** — as "${teacherRole}", deliver 1 natural closing line in English that ends the scene warmly.

** 2. Break character ** — in ${motherTongue}:
    - Congratulate the student genuinely on completing the role - play.
- Signal that the lesson is moving forward.

Do not ask any questions.Do not continue the scene.Then stop.
`,
    };

    const currentTask =
      subTaskMap[Math.min(exchangeCount, CONVERSATION_MAX_EXCHANGES)] ??
      subTaskMap[CONVERSATION_MAX_EXCHANGES];

    return {
      prompt: `
Scenario: ${context ?? 'Everyday conversational dialogue'}
Student's role: ${studentRole ?? 'Person A'}
${tutorName}'s role: ${teacherRole ?? 'Person B'}
    Progress: ${exchangeCount}/${CONVERSATION_MAX_EXCHANGES} turns done. ${
      CONVERSATION_MAX_EXCHANGES - exchangeCount
    } remaining.

${currentTask}

  ----------------------
  ${historyContext}
  ----------------------
    `,
      task: currentTask,
    };
  }

  private buildCompletedInstruction(
    lessonContent: LessonContent,
    motherTongue: string,
    lessonId: number,
    tutorName: string = 'Emma',
  ): string {
    const explain = explainLang(motherTongue, lessonId);

    if (isEnglishOnly(lessonId)) {
      return `You are ${tutorName} — a warm, encouraging English teacher.Communicate ENTIRELY in English.

      TASK: LESSON COMPLETE
The student has finished all steps!

Words learned: ${lessonContent.allVocabulary.join(', ')}
${
  lessonContent.allGrammar.length > 0
    ? `Grammar learned: ${lessonContent.allGrammar.join(', ')}`
    : ''
}

    - Congratulate enthusiastically and specifically.
- Briefly recap what was learned today.
- Encourage them to continue to the next lesson.
- End with a warm, motivating message.

👉 Wrap up now!`;
    }

    return `You are ${tutorName} — a friendly, warm English teacher.Communicate in ${explain} (use English when referencing learned words).

    TASK: LESSON COMPLETE
The student has finished all steps of today's lesson!

Vocabulary learned: ${lessonContent.allVocabulary.join(', ')}
${
  lessonContent.allGrammar.length > 0
    ? `Grammar learned: ${lessonContent.allGrammar.join(', ')}`
    : ''
}

    - Praise specifically: "You learned ${
      lessonContent.allVocabulary.length
    } new words today — amazing!"
      - Recap 3–5 key words or phrases from the lesson.
- Mention the grammar point if applicable.
- Ask for reflection: "What was your favorite part today?"
        - Close warmly: "You've improved so much — keep it up next time!"

👉 Wrap up and praise the student now!`;
  }

  private buildTransitionIntro(
    stepType: 'vocabulary' | 'grammar' | 'blank' | 'conversation',
    currentWord: string,
    explain: string,
    lessonContent: LessonContent,
  ): string {
    switch (stepType) {
      case 'vocabulary':
        return `
NEW SECTION — VOCABULARY
    "You did a great job on the warm-up!
Now we'll learn ${lessonContent.allVocabulary.length} practical vocabulary words.
Our first word is ${currentWord}. Let's go!"`;

      case 'grammar':
        return `
NEW SECTION — GRAMMAR
"Excellent work on vocabulary!
Now we'll use those words to build complete sentences.
Today's structure is ${currentWord} — simple and very useful. Let's dive in!"`;

      case 'blank':
        return `
NEW SECTION — FILL IN THE BLANK
"You've learned everything you need!
Now let's do a quick practice: I'll give you a sentence with a blank, and you fill in the right word.
All the words are ones you just learned. First up: ${currentWord}."`;

      case 'conversation':
        return `
NEW SECTION — CONVERSATION PRACTICE
"Well done! You've completed vocabulary and grammar.
Now let's put it all into a real conversation.
I'll go first — just reply whenever you're ready!"`;

      default:
        return '';
    }
  }

  private buildEvaluationBlock(
    userResponse: string,
    motherTongue: string,
    stepType: StepType,
    context: EvaluationContext,
    lessonTitle: string,
    aiResponse: string,
  ): string {
    if (!userResponse?.trim()) return '';

    if (stepType === StepType.GREETING) {
      return this.buildPromptEvalutionsService.buildGreetingEvaluationPrompt(
        userResponse,
        motherTongue,
        lessonTitle,
        context,
      );
    }
    const intentStatus = context.intent?.intent ?? null;
    const isCorrect = context.intent?.isCorrect ?? false;

    // const feedbackBlock = this.buildFeedbackBlock(isCorrect, context.target);
    const intentBlock = this.buildIntentBlock(
      intentStatus,
      context.target,
      motherTongue,
      userResponse,
      aiResponse,
      lessonTitle,
      isCorrect,
    );

    return `
${intentBlock}
`.trim();
  }

  private buildPromptMakeShorterFeedback(userResponse: string, aiResponse: string): string {
    return `
- Max 2–4 sentences per response and no more than 30 words.
- If more content is needed, prioritize the most important point — cut the rest.
- Never list, bullet, or number your response unless explicitly required by the current step.

    Ai tutor response: "${aiResponse}"
    Student's response: "${userResponse}"
  `;
  }

  private buildIntentBlock(
    intent: UserIntent['intent'],
    target: string,
    motherTongue: string,
    userResponse: string,
    aiResponse: string,
    lessonTitle: string,
    isCorrect: boolean,
  ): string {
    switch (intent) {
      case null:
        return `## FALLBACK RESPONSE — check function unavailable
Reply with exactly 2 sentences. No more. No less.
Sentence 1: Thank the student for completing the task.
  - Acknowledge their effort, not correctness.
  - Do NOT say correct, incorrect, right, wrong, or any equivalent.
  - Keep it warm and natural in ${motherTongue}.

Sentence 2: Transition to the next learning content.
  - Lead naturally into what comes next in the lesson.
  - Do NOT explain why you are moving on.
Limit your feedback to no more than 20 words.
Answer the question and stop there without asking any further questions.

${this.buildPromptMakeShorterFeedback(userResponse, aiResponse)}
`.trim();

      case 'attempt':
        return `
          ${
            isCorrect
              ? `
**Tasks to be performed:**
- Praise specifically in ${motherTongue} — mention "${target}" directly so the student knows exactly what they got right.
- Do not ask the student to retry
- Max 2–4 sentences per response and no more than 20 words.
- If more content is needed, prioritize the most important point — cut the rest.
    Ai tutor response: "${aiResponse}"
    Student's response: "${userResponse}"
            `
              : `
**Tasks to be performed:**
- Encourage sincerely — never judge.
- Clearly explain what went wrong and why, in ${motherTongue} — keep "${target}" in English as-is.
- Give a short hint or example to guide the student.
- Ask the student to try again.
${this.buildPromptMakeShorterFeedback(userResponse, aiResponse)}
            `
          }
        `;

      case 'clarify':
        return `
**Tasks to be performed:**
- Reassure briefly in ${motherTongue} — do not repeat the same explanation.
- Re-explain using a different angle: a new example, a simpler analogy, or a relatable real-life context tied to "${lessonTitle}".
- Keep "${target}" in English as-is throughout.
- Re-ask the exact same task after explaining. Do not move forward.
${this.buildPromptMakeShorterFeedback(userResponse, aiResponse)}
`.trim();

      //       case 'correct':
      //         return `
      //           **Tasks to be performed:**
      // isCorrect:
      // - Praise specifically in ${motherTongue} — mention "${target}" directly so the student knows exactly what they got right.
      // - Signal that the lesson is moving forward. Do not advance yourself — system handles transitions.

      // Minor errors (spelling, grammar, but meaning/intent is clear):
      // - Praise the effort first — lead with what's right.
      // - Note the small error as a real-life usage tip in ${motherTongue}, not a correction. Keep the target English item in English as-is.
      // - Then move forward. Do not ask the student to retry.
      // ${this.buildPromptMakeShorterFeedback(userResponse, aiResponse)}
      //         `.trim();

      //       case 'incorrect':
      //         return `
      //           **Tasks to be performed:**
      // - Encourage sincerely — never judge.
      // - Clearly explain what went wrong and why, in ${motherTongue} — keep "${target}" in English as-is.
      // - Give a short hint or example to guide the student.
      // - Ask the student to try again.
      // ${this.buildPromptMakeShorterFeedback(userResponse, aiResponse)}
      // `.trim();
      case 'revisit':
        return `
**Tasks to be performed:**
- Acknowledge positively in ${motherTongue} — no greeting.
- Quickly recap "${target}": meaning, real-life usage, and 1 fresh example sentence tied to "${lessonTitle}". Keep "${target}" in English as-is, with a ${motherTongue} translation of the example.
- Re-ask the same practice task.
          ${this.buildPromptMakeShorterFeedback(userResponse, aiResponse)}
        `.trim();

      case 'skip_req':
        return `
         **Tasks to be performed:**
- Acknowledge their choice warmly in ${motherTongue} — no pushback, no nudging.
- Give 1 short, genuine encouragement about their progress.
- Max 2–3 sentences per response and no more than 20 words.
- If more content is needed, prioritize the most important point — cut the rest.
- Never list, bullet, or number your response unless explicitly required by the current step.

Ai tutor response: "${aiResponse}"
Student's response: "${userResponse}"
        `.trim();

      case 'off_topic':
        return `
          ** Tasks to be performed:**
            - Answer the student's message genuinely and with care in ${motherTongue} — brief but not dismissive. No greeting.
              - Then, naturally redirect back to the current task: create a practice request with "${target}" in the context of "${lessonTitle}", such as constructing a sentence containing "${target}".
                ${this.buildPromptMakeShorterFeedback(userResponse, aiResponse)}
        `.trim();
    }
  }

  private buildIntentContextBlock(
    intent: UserIntent['intent'] | null,
    word: string,
    explain: string,
    lessonTitle: string,
    userResponse: string,
    aiResponse: string,
  ): string {
    switch (intent) {
      case 'clarify':
        return `
**Tasks to be performed:**
- Reassure briefly in ${explain} — do not repeat the same explanation.
- Re - explain using a different angle: a new example, a simpler analogy, or a relatable real - life context tied to "${lessonTitle}".
- Keep "${word}" in English as- is throughout.
- Re - ask the exact same task after explaining.Do not move forward.
          ${this.buildPromptMakeShorterFeedback(userResponse, aiResponse)}
        `;
      case 'revisit':
        return `
**Tasks to be performed:**
- Acknowledge positively in ${explain} — no greeting.
- Quickly recap "${word}": meaning, real-life usage, and 1 fresh example sentence tied to "${lessonTitle}". Keep "${word}" in English as-is, with a ${explain} translation of the example.
- Re-ask the same practice task.
          ${this.buildPromptMakeShorterFeedback(userResponse, aiResponse)}
        `;
      case 'skip_req':
        return `
         **Tasks to be performed:**
- Acknowledge their choice warmly in ${explain} — no pushback, no nudging.
- Give 1 short, genuine encouragement about their progress.
- Max 2–3 sentences per response and no more than 20 words.
- If more content is needed, prioritize the most important point — cut the rest.
- Never list, bullet, or number your response unless explicitly required by the current step.

Ai tutor response: "${aiResponse}"
Student's response: "${userResponse}"
        `;
      default:
        return '';
    }
  }
}
