import { AzurePronunciationService } from '@modules/azure-pronunciation/services/azure-pronunciation.service';
import {
  UserProgressLearningLessonHistory,
  UserType,
} from '@modules/history/entities/history-progress-learning-lesson.entity';
import { UserProgressHistory } from '@modules/history/entities/history-progress-learning.entity';
import { HistoriesLearningPathService } from '@modules/history/services/histories-learning.service';
import { LearningLesson } from '@modules/learning/entities/lesson.entity';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { OpenAIService } from '@modules/openai/services/openai.service';
import { Profile } from '@modules/profile/entities/profile.entity';
import { ProfileLevelService } from '@modules/profile-level/services/profile-level.service';
import { CoinTransactionSource } from '@modules/coin/entities/coin-transaction.entity';
import { CoinService } from '@modules/coin/services/coin.service';
import { User } from '@modules/user/entities/user.entity';
import { HistoryRoleplayLivekit } from '@modules/role-play-livekit/entities/history-roleplay-livekit.entity';
import {
  ProgressRoleplayLivekit,
  UserType as RoleplayProgressUserType,
} from '@modules/role-play-livekit/entities/progress-roleplay-livekit.entity';
import {
  Roleplay,
  TypeRoleplayLearning,
} from '@modules/role-play-livekit/entities/roleplay.entity';
import { ProgressSpeak } from '@modules/speaks/entities/progress-speak.entity';
import { Speak, TypeSpeak } from '@modules/speaks/entities/speak.entity';
import { SpeaksService } from '@modules/speaks/services/speaks.service';
import { Step, StepType } from '@modules/step/entities/step.entity';
import { BadRequestException, Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { downloadVoiceUrlToBuffer } from '@share/utils/download-wav.utils';
import {
  calculateCommunicationScore,
  calculateCompletionRate,
  calculateFluencyScore,
  calculateGrammarScore,
  calculateGrammarTab1Score,
  calculateOverallFromDimensions,
  calculatePronunciationScore,
  calculateTab1Score,
  calculateVocabAccuracy,
  calculateVocabularyScore,
  clusterSessionSignals,
  evaluatePronunciationByMode,
  foldSessionEMA,
  mappingLevel,
  PronunciationAssessmentResult,
  SessionSignal,
} from '@share/utils/evalution.utils';
import { toIntDeep } from '@share/utils/format-int.utils';
import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';
import { API_MESSAGE } from 'src/common/constants/api-message.constant';
import { Level } from 'src/common/enums/level.enum';
import { DataSource, DeepPartial } from 'typeorm';
import {
  EvaluationModeEnum,
  EvaluationTypeEnum,
  LearningStepTypeEnum,
} from '../const/evaluation.const';
import { DemoEvaluationDto } from '../dtos/demo-evaluation.dto';
import { LearningEvaluationDto } from '../dtos/learning-evaluation.dto';
import { RoleplayEvaluationDto } from '../dtos/roleplay-evaluation.dto';
import { SpeakEvaluationDto } from '../dtos/speak-evaluation.dto';
import { EvaluationHistory } from '../entities/evalution-history.entity';
import { LessonEvaluationSummary } from '../entities/lesson-evaluation-summary.entity';
import { UserLevelScoreSnapshot } from '../entities/user-level-score-snapshot.entity';
import {
  buildMinimalPronunciation,
  extractPaAvg,
  extractPaAvgFromRows,
  extractPronunciationIssues,
  getRecognizedText,
  getWavMetaFromBuffer,
  getWavMetaFromPath,
  MinimalPronunciation,
  pickLatestByKey,
  PronunciationIssue,
  safeUnlink,
} from '../helper/evalution.helper';
import { EvaluationHistoryService } from './evalution-history.service';

type FormattedAssessmentScore = {
  key:
    | 'pron_score'
    | 'fluency_score'
    | 'prosody_score'
    | 'grammar_score'
    | 'comm_score'
    | 'accuracy_score';
  score: number;
};

type AzureWordDetail = {
  Word?: string;
  AccuracyScore?: number;
  Syllables?: Array<{
    Grapheme?: string;
    AccuracyScore?: number;
  }>;
  Phonemes?: Array<{
    Phoneme?: string;
    AccuracyScore?: number;
  }>;
};

type AzureAssessmentDetail = PronunciationAssessmentResult & {
  CompletenessScore: number;
  NBest?: Array<{
    Words?: AzureWordDetail[];
  }>;
};

@Injectable()
export class EvaluationService {
  constructor(
    private readonly azureService: AzurePronunciationService,
    private readonly profileLevelService: ProfileLevelService,
    private readonly evalutionHistoryService: EvaluationHistoryService,
    private readonly dataSource: DataSource,
    private readonly openaiService: OpenAIService,
    private readonly logger: WinstonLoggerService,
    private readonly cacheInvalidation: CacheInvalidationService,
    private readonly speaksService: SpeaksService,
    private readonly historiesLearningPathService: HistoriesLearningPathService,
    private readonly coinService: CoinService,
  ) {}

  private buildEvaluationHistory(
    base: {
      userId: string;
      lessonId?: number;
      evaluationType: EvaluationTypeEnum;
      mode: EvaluationModeEnum;
      recognizedText: string;
      audioFileName: string;
      finalScore: number;
      commScore: number;
      mappedLevel: Level;
      fluencyScore: number;
      pronunciationScore: number;
      prosodyScore: number;
      paEval: unknown;
      azureRaw: unknown;
    },
    extra: DeepPartial<EvaluationHistory> = {},
  ): EvaluationHistory {
    return this.evalutionHistoryService.buildHistory({
      userId: base.userId,
      lessonId: base.lessonId,
      evaluationType: base.evaluationType,
      mode: base.mode,
      recognizedText: base.recognizedText,
      audioFileName: base.audioFileName,
      finalScore: base.finalScore,
      prosodyScore: base.prosodyScore,
      completenessScore: base.commScore,
      pronunciationScore: base.pronunciationScore,
      fluencyScore: base.fluencyScore,
      mappedLevel: base.mappedLevel,
      evaluationResult: base.paEval as unknown as Record<string, unknown>,
      rawAssessmentResponse: base.azureRaw as Record<string, unknown>,
      ...extra, // wordId, referenceText, ... nếu có
    });
  }

  async assessLearning(dto: LearningEvaluationDto) {
    const progressById = await this.historiesLearningPathService.getMessageProgressById(
      dto.progressId,
    );

    const audioPath = undefined;
    const audioBuffer = await downloadVoiceUrlToBuffer(progressById.voiceUrl);
    try {
      const wavMeta = await this.resolveWavMeta(audioPath, audioBuffer);
      const azure = await this.azureService.assess({
        audioPath,
        audioBuffer,
        mode: EvaluationModeEnum.UNSCRIPTED,
        sampleRate: wavMeta.sampleRate,
      });

      // const { paEval, recognizedText, finalScore, mappedLevel } = this.buildEvaluationResult(
      //   azure.raw,
      // );

      // const evaluationResult = {
      //   ...paEval,
      // } as Record<string, unknown>;
      // const evaluationResultInt = toIntDeep(evaluationResult);
      // const paEvalInt = toIntDeep(paEval);
      // const azureRawInt = toIntDeep(azure.raw);

      const recognizedText = getRecognizedText(azure.raw);

      // const detectedLanguage = this.detectiveLanguageService.detect(recognizedText);
      // if (detectedLanguage.language !== 'en') {
      //   throw new BadRequestException(
      //     `Detected language is not English: ${detectedLanguage.language}`,
      //   );
      // }

      const paEval = evaluatePronunciationByMode('UNSCRIPTED', azure.raw);
      const finalScore = Math.round(Number(paEval.raw_best.pron_score) ?? 0);
      const mappedLevel = mappingLevel(finalScore);

      const gptEval = await this.evaluateRoleplayWithOpenAI({
        userAnswer: recognizedText,
      });
      const evaluationResult = {
        ...paEval,
        gpt_eval: gptEval,
      } as Record<string, unknown>;
      const evaluationResultInt = toIntDeep(evaluationResult);
      const paEvalInt = toIntDeep(paEval);
      const azureRawInt = toIntDeep(azure.raw);
      const formattedAssessmentResponse = this.formatAssessmentResponse({
        paEval: paEvalInt,
        gptEval,
        azureRaw: azureRawInt,
      });

      const scoreMap = new Map(
        formattedAssessmentResponse.scores.map((score) => [score.key, score.score]),
      );

      const history = this.buildEvaluationHistory(
        {
          userId: dto.userId,
          lessonId: dto.lessonId,
          evaluationType: EvaluationTypeEnum.LEARNING,
          mode: EvaluationModeEnum.UNSCRIPTED,
          recognizedText,
          audioFileName: progressById.voiceUrl,
          finalScore,
          fluencyScore: scoreMap.get('fluency_score') ?? 0,
          pronunciationScore: scoreMap.get('pron_score') ?? 0,
          prosodyScore: scoreMap.get('prosody_score') ?? 0,
          commScore: scoreMap.get('comm_score') ?? 0,
          mappedLevel,
          paEval: formattedAssessmentResponse,
          azureRaw: null,
        },
        {
          stepType: dto.stepType || null,
          evaluationResult: null,
        },
      );
      this.fireAndForgetSave(
        history,
        dto.userId,
        dto.lessonId,
        null,
        EvaluationTypeEnum.LEARNING,
        dto.progressId,
      );
      return {
        success: true,
        message: API_MESSAGE.CREATE_SUCCESS,
        data: {
          progressId: dto.progressId,
          comment: gptEval.comment,
          evaluationType: EvaluationTypeEnum.LEARNING,
          evaluationResult: evaluationResultInt,
          mappedLevel,
          rawAssessmentResponse: this.formatAssessmentResponse({
            paEval: paEvalInt,
            azureRaw: azureRawInt,
          }),
        },
      };
    } finally {
      await safeUnlink(audioPath);
    }
  }

  private async resolveWavMeta(filePath: string | undefined, buffer: Buffer) {
    return filePath ? await getWavMetaFromPath(filePath) : getWavMetaFromBuffer(buffer);
  }

  // private buildEvaluationResult(raw: PronunciationAssessmentResult) {
  //   const paEval = evaluatePronunciationByMode('UNSCRIPTED', raw);
  //   return {
  //     paEval,
  //     recognizedText: getRecognizedText(raw),
  //     finalScore: paEval.pa_avg.pron_score,
  //     mappedLevel: mappingLevel(paEval.pa_avg.pron_score),
  //   };
  // }

  private formatAssessmentResponse(params: {
    paEval?: unknown;
    gptEval?: unknown;
    azureRaw?: PronunciationAssessmentResult | PronunciationAssessmentResult[];
  }): {
    scores: FormattedAssessmentScore[];
    words: Array<Record<string, unknown>>;
    message: string | undefined;
  } {
    const scores: FormattedAssessmentScore[] = [];
    const paEval = params.paEval as { raw_best?: Record<string, unknown> } | undefined;
    const gptEval = params.gptEval as Record<string, unknown> | undefined;
    const paAvg = paEval?.raw_best;

    this.pushFormattedScore(scores, 'pron_score', paAvg?.pron_score);
    this.pushFormattedScore(scores, 'fluency_score', paAvg?.fluency_score);
    this.pushFormattedScore(scores, 'prosody_score', paAvg?.prosody_score);
    this.pushFormattedScore(scores, 'grammar_score', gptEval?.grammar_score);
    this.pushFormattedScore(scores, 'comm_score', paAvg?.comm_score);
    this.pushFormattedScore(scores, 'accuracy_score', paAvg?.accuracy_score);

    const utterances = Array.isArray(params.azureRaw)
      ? params.azureRaw
      : params.azureRaw
        ? [params.azureRaw]
        : [];

    const words: Array<Record<string, unknown>> = [];
    for (const utterance of utterances as AzureAssessmentDetail[]) {
      const best = utterance.NBest?.[0];
      this.pushFormattedScore(scores, 'comm_score', best.CompletenessScore);
      if (!Array.isArray(best?.Words)) continue;

      for (const word of best.Words) {
        const formattedWord: Record<string, unknown> = {};
        if (typeof word.Word === 'string') formattedWord.word = word.Word;
        if (typeof word.AccuracyScore === 'number') {
          formattedWord.accuracy_score = word.AccuracyScore;
        }

        const syllables = (word.Syllables ?? [])
          .map((syllable) => {
            const item: Record<string, unknown> = {};
            if (typeof syllable.Grapheme === 'string') item.grapheme = syllable.Grapheme;
            if (typeof syllable.AccuracyScore === 'number') {
              item.accuracy_score = syllable.AccuracyScore;
            }
            return item;
          })
          .filter((item) => Object.keys(item).length > 0);
        if (syllables.length > 0) formattedWord.syllables = syllables;

        const phonemes = (word.Phonemes ?? [])
          .map((phoneme) => {
            const item: Record<string, unknown> = {};
            if (typeof phoneme.Phoneme === 'string') item.phoneme = phoneme.Phoneme;
            if (typeof phoneme.AccuracyScore === 'number') {
              item.accuracy_score = phoneme.AccuracyScore;
            }
            return item;
          })
          .filter((item) => Object.keys(item).length > 0);
        if (phonemes.length > 0) formattedWord.phonemes = phonemes;

        if (Object.keys(formattedWord).length > 0) words.push(formattedWord);
      }
    }

    return {
      scores: toIntDeep(scores),
      words: toIntDeep(words),
      message: gptEval ? (gptEval.comment as string | '') : '',
    };
  }

  private pushFormattedScore(
    scores: FormattedAssessmentScore[],
    key: FormattedAssessmentScore['key'],
    score: unknown,
  ) {
    if (typeof score !== 'number' || Number.isNaN(score)) return;
    scores.push({ key, score });
  }

  fireAndForgetSave(
    history: EvaluationHistory,
    userId: string,
    lessonId?: number,
    wordId?: number,
    type?: EvaluationTypeEnum,
    progressId?: number,
  ) {
    const run = async () => {
      const evalutionHistory = await this.evalutionHistoryService.saveEvaluationHistory(history);
      if (type === EvaluationTypeEnum.LEARNING) {
        await this.linkLearnPathEvaluationToProgress({
          evaluationHistoryId: evalutionHistory.id,
          userId,
          lessonId,
          progressId,
        });
      }

      if (type === EvaluationTypeEnum.ROLEPLAY) {
        await this.linkRoleplayEvaluationToProgress({
          evaluationHistoryId: evalutionHistory.id,
          userId,
          lessonId,
          progressId,
        });
      }
      await this.afterEvaluationHistorySaved(history, userId, lessonId, wordId);
    };
    run().catch((err) => this.logger.error('Error updating summaries', err));
  }

  private async afterEvaluationHistorySaved(
    history: EvaluationHistory,
    userId: string,
    lessonId?: number,
    wordId?: number,
  ) {
    await this.cacheInvalidation.invalidateEvaluation(userId, lessonId);
    await this.cacheInvalidation.invalidateLessonResultsByUser(userId);
    await Promise.all([
      lessonId ? this.updateLessonSummary(userId, lessonId) : Promise.resolve(),
      this.updateOverallUserSummary(userId),
    ]);
    if (history.evaluationType === EvaluationTypeEnum.SPEAK) {
      await this.cacheInvalidation.invalidateSpeakOverview(userId, lessonId);
      await this.speaksService.updateIsEvaluationWord(wordId, lessonId);
    }
  }

  private async linkLearnPathEvaluationToProgress(params: {
    evaluationHistoryId?: string;
    userId: string;
    lessonId: number;
    progressId?: number;
  }) {
    if (!params.evaluationHistoryId) return;
    const progressRepo = this.dataSource.getRepository(UserProgressLearningLessonHistory);
    if (params.progressId) {
      await progressRepo.update(
        {
          id: params.progressId,
          userType: RoleplayProgressUserType.USER,
        },
        { evaluationHistoryId: params.evaluationHistoryId },
      );
      return;
    }

    const historyId = await this.dataSource.getRepository(UserProgressHistory).findOne({
      where: { userId: params.userId, lessonId: params.lessonId },
      order: { createdAt: 'DESC' },
      select: ['id'],
    });
    if (!historyId) return;

    const progress = await progressRepo
      .createQueryBuilder('progress')
      .where('progress.historyRoleplayId = :historyId', { historyId })
      .andWhere('progress.userType = :userType', { userType: UserType.USER })
      .andWhere('progress.evaluationHistoryId IS NULL')
      .orderBy('progress.createdAt', 'DESC')
      .addOrderBy('progress.id', 'DESC')
      .getOne();

    if (!progress) return;
    await progressRepo.update(progress.id, { evaluationHistoryId: params.evaluationHistoryId });
  }

  private async linkRoleplayEvaluationToProgress(params: {
    evaluationHistoryId?: string;
    userId: string;
    lessonId: number;
    progressId?: number;
  }) {
    if (!params.evaluationHistoryId) return;

    const progressRepo = this.dataSource.getRepository(ProgressRoleplayLivekit);
    if (params.progressId) {
      await progressRepo.update(
        {
          id: params.progressId,
          userType: RoleplayProgressUserType.USER,
        },
        { evaluationHistoryId: params.evaluationHistoryId },
      );
      return;
    }

    const historyId = await this.dataSource.getRepository(HistoryRoleplayLivekit).findOne({
      where: { userId: params.userId, roleplayId: params.lessonId },
      order: { createdAt: 'DESC' },
      select: ['id'],
    });

    if (!historyId) return;

    const progress = await progressRepo
      .createQueryBuilder('progress')
      .where('progress.historyRoleplayId = :historyId', { historyId })
      .andWhere('progress.userType = :userType', { userType: RoleplayProgressUserType.USER })
      .andWhere('progress.evaluationHistoryId IS NULL')
      .orderBy('progress.createdAt', 'DESC')
      .addOrderBy('progress.id', 'DESC')
      .getOne();

    if (!progress) return;
    await progressRepo.update(progress.id, { evaluationHistoryId: params.evaluationHistoryId });
  }

  //   private async getLatestLearningStepContext(
  //     userId: string,
  //     lessonId: number,
  //     stepType: LearningStepTypeEnum,
  //   ): Promise<{
  //     stepId?: number;
  //     stepTitle?: string;
  //     wordOrStructure?: string;
  //     stepContent?: string;
  //   } | null> {
  //     const historyRepo = this.dataSource.getRepository(UserProgressLearningLessonHistory);

  //     const raw = await historyRepo
  //       .createQueryBuilder('h')
  //       .innerJoin(UserProgressHistory, 'p', 'p.id = h.userProgressHistoryId')
  //       .innerJoin(Step, 's', 's.id = h.step')
  //       .leftJoin('s.contents', 'sc', 'sc.language = s.language')
  //       .where('p.userId = :userId', { userId })
  //       .andWhere('p.lessonId = :lessonId', { lessonId })
  //       .andWhere('h.userType = :userType', { userType: UserType.USER })
  //       .andWhere('s.type = :stepType', { stepType })
  //       .orderBy('h.createdAt', 'DESC')
  //       .select([
  //         'h.step AS stepId',
  //         's.title AS stepTitle',
  //         's.word_or_structure AS wordOrStructure',
  //         'sc.content AS stepContent',
  //       ])
  //       .limit(1)
  //       .getRawOne<{
  //         stepId?: number;
  //         stepTitle?: string;
  //         wordOrStructure?: string;
  //         stepContent?: string;
  //       }>();

  //     this.logger.log(`Get history report learning: ${raw}`);

  //     if (!raw) return null;
  //     return {
  //       stepId: raw.stepId,
  //       stepTitle: raw.stepTitle,
  //       wordOrStructure: raw.wordOrStructure,
  //       stepContent: raw.stepContent,
  //     };
  //   }

  //   private async evaluateVocabGrammarWithOpenAI(params: {
  //     userAnswer: string;
  //     stepType: LearningStepTypeEnum;
  //     target: string;
  //     stepTitle: string;
  //     stepContent: string;
  //     timeoutMs?: number;
  //   }): Promise<{ vocab_score: number; grammar_score: number; is_relevant: boolean }> {
  //     const { userAnswer, stepType, target, stepTitle, stepContent } = params;

  //     if (!userAnswer?.trim()) {
  //       return { vocab_score: 0, grammar_score: 0, is_relevant: false };
  //     }
  //     if (!target && !stepContent) {
  //       this.logger.log('[EvalLearning] Missing target and stepContent for GPT eval');
  //       return { vocab_score: 0, grammar_score: 0, is_relevant: false };
  //     }

  //     this.logger.log(
  //       `[EvalLearning] GPT context stepType=${stepType} target="${target}" stepTitle="${stepTitle}"`,
  //     );

  //     const prompt = `
  // You are an English teacher. Evaluate the user's answer for vocabulary and grammar.

  // Step type: ${stepType}
  // Target word/structure: "${target}"
  // Step title: "${stepTitle}"
  // Step content/context: "${stepContent}"
  // User answer: "${userAnswer}"

  // Rules:
  // - Return JSON only.
  // - Scores are 0-100.
  // - If the answer is unrelated to the target OR the step content/context, set vocab_score=0, grammar_score=0, is_relevant=false.
  // - Otherwise, is_relevant=true and score accordingly.

  // JSON format:
  // {"vocab_score": number, "grammar_score": number, "is_relevant": boolean}
  // `.trim();

  //     try {
  //       const timeoutMs = params.timeoutMs ?? 7000;
  //       const raw = await Promise.race([
  //         this.openaiService.callPrompt(prompt, {
  //           temperature: 0,
  //           max_completion_tokens: 200,
  //         }),
  //         new Promise<string>((_, reject) =>
  //           setTimeout(() => reject(new Error('OpenAI eval timeout')), timeoutMs),
  //         ),
  //       ]);
  //       const parsed = JSON.parse(raw) as {
  //         vocab_score?: number;
  //         grammar_score?: number;
  //         is_relevant?: boolean;
  //       };
  //       this.logger.log(`OpenAI eval raw: ${raw}`);
  //       return {
  //         vocab_score: Number(parsed.vocab_score ?? 0),
  //         grammar_score: Number(parsed.grammar_score ?? 0),
  //         is_relevant: Boolean(parsed.is_relevant),
  //       };
  //     } catch (err) {
  //       this.logger.error(
  //         `[EvalLearning] OpenAI eval failed: ${err instanceof Error ? err.message : String(err)}`,
  //         err instanceof Error ? (err.stack ?? err.message) : String(err),
  //       );
  //       return { vocab_score: 0, grammar_score: 0, is_relevant: false };
  //     }
  //   }

  private async evaluateRoleplayWithOpenAI(params: {
    userAnswer: string;
    timeoutMs?: number;
  }): Promise<{ grammar_score: number; comm_score: number; comment: string }> {
    const { userAnswer } = params;
    if (!userAnswer?.trim()) {
      return { grammar_score: 0, comm_score: 0, comment: 'You doing great' };
    }

    const prompt = `
You are an English teacher. Evaluate the user's answer for grammar quality and communication effectiveness.

User answer: "${userAnswer}"

Rules:
- Return JSON only.
- Score is 0-100.
- communication effectiveness considers clarity, relevance, and coherence.

JSON format:
{"grammar_score": number, "comm_score": number, "comment": "a comment in English under 10 words"}
`.trim();

    try {
      const timeoutMs = params.timeoutMs ?? 7000;
      const raw = await Promise.race([
        this.openaiService.callPrompt(prompt, {
          temperature: 0,
          max_completion_tokens: 120,
        }),
        new Promise<string>((_, reject) =>
          setTimeout(() => reject(new Error('OpenAI eval timeout')), timeoutMs),
        ),
      ]);
      const parsed = JSON.parse(raw) as {
        grammar_score?: number;
        comm_score?: number;
        comment: string;
      };
      this.logger.log(`OpenAI roleplay eval raw: ${raw}`);
      return {
        grammar_score: Number(parsed.grammar_score ?? 0),
        comm_score: Number(parsed.comm_score ?? 0),
        comment: parsed.comment,
      };
    } catch (err) {
      this.logger.error(
        `[EvalRoleplay] OpenAI eval failed: ${err instanceof Error ? err.message : String(err)}`,
        err instanceof Error ? (err.stack ?? err.message) : String(err),
      );
      return { grammar_score: 0, comm_score: 0, comment: 'You doing great' };
    }
  }

  /**
   * Speak-Result pronunciation coach prompt (LearnPro spec "Phản hồi kết quả
   * phát âm của AI" v1.0). Feeds the LLM a MINIMAL_JSON (only problematic words
   * + each word's worst phoneme) and asks for a ≤15-word, single-phoneme,
   * Markdown-bold tip in the learner's native language. Azure phoneme code → IPA
   * conversion is done by the model via the mapping table embedded below.
   */
  private buildSpeakFeedbackPrompt(
    minimal: MinimalPronunciation,
    nativeLanguage: string,
  ): string {
    return `
You are an English pronunciation coach.
CRITICAL LANGUAGE RULE: Write your ENTIRE reply ONLY in ${nativeLanguage}.
Do NOT use any other language. The example outputs further below are written in
several DIFFERENT languages PURELY to show the **bold** formatting — you MUST NOT
copy their language; only copy the formatting. If ${nativeLanguage} is English,
reply in English.
The learner just completed an English pronunciation exercise.
Below is their assessment result (only problematic words included):
${JSON.stringify(minimal)}

Instructions:
- Maximum 15 words in ${nativeLanguage}
- Identify the single worst phoneme error (lowest score in ph[])
- Convert Azure phoneme code to IPA (e.g. "ao"→/ɔː/, "ae"→/æ/, "iy"→/iː/)
- If words[] is empty or score >= 95: give brief praise only

Phoneme mapping reference:
ao→/ɔː/, ae→/æ/, iy→/iː/, ah→/ʌ/, eh→/ɛ/,
uw→/uː/, uh→/ʊ/, er→/ɜː/, ay→/aɪ/, aw→/aʊ/,
oy→/ɔɪ/, th→/θ/, dh→/ð/, sh→/ʃ/, zh→/ʒ/,
ch→/tʃ/, jh→/dʒ/, ng→/ŋ/, r→/r/

Formatting rules (Markdown):
- Wrap the word in bold
- Wrap the IPA phoneme in bold
- Wrap the core fix tip (1-2 key words) in bold
- Plain text for the rest
- No bullet points, no headers

Output examples — FORMAT ONLY (each is a DIFFERENT language just to show bold
placement; DO NOT copy their language — write in ${nativeLanguage}):
- "Âm **/ɔː/** trong **boarding** chưa đúng. Tròn môi, **kéo dài** âm hơn."
- "**boarding**의 **/ɔː/** 발음이 짧아요. 입술을 둥글게 **길게** 발음하세요."
- "**boarding**の**/ɔː/**が短い。口を丸めて**長く**伸ばして。"

Output: Markdown text only, no extra formatting beyond bold.
Reply LANGUAGE: ${nativeLanguage} ONLY.
`.trim();
  }

  // private async evaluateSpeakFeedbackWithOpenAI(params: {
  //   attempts: Array<{ recognizedText: string; issues: PronunciationIssue[] }>;
  //   timeoutMs?: number;
  // }): Promise<string> {
  //   const prompt = this.buildSpeakFeedbackPrompt(params.attempts);
  //   try {
  //     const timeoutMs = params.timeoutMs ?? 9000;
  //     const raw = await Promise.race([
  //       this.openaiService.callPrompt(prompt, {
  //         temperature: 0.2,
  //         max_completion_tokens: 220,
  //       }),
  //       new Promise<string>((_, reject) =>
  //         setTimeout(() => reject(new Error('OpenAI speak eval timeout')), timeoutMs),
  //       ),
  //     ]);
  //     this.logger.log(`OpenAI speak eval raw: ${raw}`);
  //     return raw;
  //   } catch (err) {
  //     this.logger.error(
  //       `[EvalSpeak] OpenAI eval failed: ${err instanceof Error ? err.message : String(err)}`,
  //       err instanceof Error ? (err.stack ?? err.message) : String(err),
  //     );
  //     return '';
  //   }
  // }

  private async streamSpeakFeedbackWithOpenAI(params: {
    userId: string;
    minimal: MinimalPronunciation;
    onToken: (token: string) => void;
  }): Promise<string> {
    const profile = await this.dataSource.getRepository(Profile).findOne({
      where: { userId: params.userId },
      select: ['nativeLanguage'],
    });
    const nativeLanguage = profile?.nativeLanguage?.trim() || 'English';
    const prompt = this.buildSpeakFeedbackPrompt(params.minimal, nativeLanguage);
    return await this.openaiService.streamPrompt(prompt, {
      temperature: 0.2,
      max_completion_tokens: 120,
      onToken: params.onToken,
    });
  }

  // private extractIssuesFromHistory(history: EvaluationHistory): PronunciationIssue[] {
  //   const result = history?.evaluationResult as Record<string, unknown> | null | undefined;
  //   const gptEval = (result?.gpt_eval as Record<string, unknown>) ?? undefined;
  //   const issues = gptEval?.issues as PronunciationIssue[] | undefined;
  //   if (Array.isArray(issues) && issues.length > 0) {
  //     return issues.filter((item) => Boolean(item?.word));
  //   }

  //   const raw = history?.rawAssessmentResponse as PronunciationAssessmentResult | undefined;
  //   if (!raw) return [];
  //   return extractPronunciationIssues(raw);
  // }

  private extractIssuesFromFolderHistory(history: EvaluationHistory): PronunciationIssue[] {
    const result = history?.evaluationResult as Record<string, unknown> | null | undefined;
    const gptEval = (result?.gpt_eval as Record<string, unknown>) ?? undefined;
    const issues = gptEval?.issues as PronunciationIssue[] | undefined;
    if (Array.isArray(issues) && issues.length > 0) {
      return issues.filter((item) => Boolean(item?.word));
    }

    const raw = history?.rawAssessmentResponse as PronunciationAssessmentResult | undefined;
    if (!raw) return [];
    return extractPronunciationIssues(raw);
  }

  private async collectSpeakAttemptsFolder(params: {
    userId: string;
    lessonId?: number;
    folderId?: string;
    wordId?: number;
    referenceText?: string;
    current: { recognizedText: string; issues: PronunciationIssue[] };
    limit?: number;
  }): Promise<Array<{ recognizedText: string; issues: PronunciationIssue[] }>> {
    const lessonId =
      typeof params.lessonId === 'number'
        ? params.lessonId
        : params.folderId
          ? Number(params.folderId)
          : undefined;
    const histories = lessonId
      ? await this.evalutionHistoryService.getSpeakHistoryForAggregate({
          userId: params.userId,
          lessonId,
          wordId: params.wordId,
          referenceText: params.referenceText,
          limit: params.limit ?? 5,
        })
      : [];

    const previousAttempts = histories
      .slice()
      .reverse()
      .map((history) => ({
        recognizedText:
          getRecognizedText(history.rawAssessmentResponse as PronunciationAssessmentResult) ?? '',
        issues: this.extractIssuesFromFolderHistory(history),
      }));

    return [...previousAttempts, params.current];
  }

  private async computeLearningMetricsByHistory(userId: string, lessonId?: number) {
    // PRD §7 (bảng 66): LearnPath Tab1 CHỈ feed Vocabulary + Grammar.
    // Nguồn = evaluation_histories do agent ghi qua record_attempt: mỗi row 1
    // lượt trả lời, step_type = vocabulary|blank, evaluation_result.correct =
    // đúng/sai. (Row Azure pronunciation có evaluation_result NULL → loại trừ.)
    //
    // Trước đây countCorrect đọc user_progress_learning_lesson_history qua
    // isCorrect=true + join Step s.id=h.step — nhưng agent KHÔNG ghi isCorrect
    // (NULL) và h.step là số đếm chứ không phải step-FK → luôn ra 0 → Home skill=0.
    //
    // Chốt (B1): vocab_accuracy = correct/total (mọi lần đúng, KHÔNG cần first-try);
    // grammar_tab1_score = CHỈ dựa trên fill_blank (step_type=blank); own-example
    // chưa được agent ghi nên ownExampleScore=0.
    const evalRepo = this.dataSource.getRepository(EvaluationHistory);

    const countByStep = async (stepType: LearningStepTypeEnum) => {
      const qb = evalRepo
        .createQueryBuilder('h')
        .where('h.userId = :userId', { userId })
        .andWhere('h.evaluationType = :type', { type: EvaluationTypeEnum.LEARNING })
        .andWhere('h.stepType = :stepType', { stepType })
        // chỉ lấy row record_attempt (có cờ correct); bỏ row Azure pronunciation
        .andWhere("h.evaluation_result ->> 'correct' IS NOT NULL");
      if (lessonId) qb.andWhere('h.lessonId = :lessonId', { lessonId });
      const raw = await qb
        .select('COUNT(*)', 'total')
        .addSelect(
          "COUNT(*) FILTER (WHERE h.evaluation_result ->> 'correct' = 'true')",
          'correct',
        )
        .getRawOne<{ total: string; correct: string }>();
      return { total: Number(raw?.total ?? 0), correct: Number(raw?.correct ?? 0) };
    };

    const [vocab, blank] = await Promise.all([
      countByStep(LearningStepTypeEnum.VOCABULARY),
      countByStep(LearningStepTypeEnum.BLANK),
    ]);

    const vocabAccuracy = calculateVocabAccuracy(vocab.correct, vocab.total);
    const fillBlankScore = calculateVocabAccuracy(blank.correct, blank.total);
    const ownExampleScore = 0; // own-example chưa ghi → grammar chỉ từ fill_blank
    const grammarTab1Score = fillBlankScore; // grammar = chỉ fill_blank (chốt B1)

    const completedSteps =
      (vocab.total > 0 && vocab.correct >= vocab.total ? 1 : 0) +
      (blank.total > 0 && blank.correct >= blank.total ? 1 : 0);
    const completionRate = calculateCompletionRate(completedSteps, 2);

    const tab1Score = calculateTab1Score(vocabAccuracy, grammarTab1Score, completionRate);

    return {
      vocabAccuracy,
      fillBlankScore,
      ownExampleScore,
      grammarTab1Score,
      completionRate,
      tab1Score,
      totals: { vocab: vocab.total, grammar: 0, blank: blank.total },
      corrects: { vocab: vocab.correct, grammar: 0, blank: blank.correct },
    };
  }

  /**
   * Vocab/Grammar Tab1 cho HOME = ĐỘ PHỦ toàn Level user đang học (user chốt
   * 2026-06-10), KHÁC computeLearningMetricsByHistory (độ chính xác per-lesson,
   * dùng cho màn Result per-lesson — giữ nguyên):
   *   - vocab_accuracy   = (DISTINCT word_id trả lời ĐÚNG) / (tổng learning_word của Level) × 100
   *   - grammar_tab1     = (DISTINCT (lesson_id,blank_index) ĐÚNG) / (tổng blank steps của Level) × 100
   * Định danh item lấy từ evaluation_histories.evaluation_result (agent ghi
   * word_id / lesson_id+blank_index). Level = profiles.current_level ?? level
   * (= learning_level.name). Điểm là "tiến độ chinh phục level" (thấp lúc đầu).
   */
  private async computeLearningMetricsByLevel(
    userId: string,
  ): Promise<{ vocabAccuracy: number; grammarTab1Score: number }> {
    const profRows = await this.dataSource.query(
      `SELECT COALESCE(level, current_level)::text AS lvl FROM profiles WHERE user_id = $1 LIMIT 1`,
      [userId],
    );
    const lvl = profRows?.[0]?.lvl;
    if (!lvl) return { vocabAccuracy: 0, grammarTab1Score: 0 };

    const totalRows = await this.dataSource.query(
      `SELECT
         (SELECT count(*) FROM learning_word w
            JOIN learning_content c ON c.id = w."contentId"
            JOIN learning_lesson l ON l.id = c."lessonId"
            JOIN learning_unit u ON u.id = l."unitId"
            JOIN learning_level lv ON lv.id = u."levelId"
          WHERE lv.name = $1) AS total_words,
         (SELECT count(*) FROM steps s
            JOIN learning_lesson l ON l.id = s."lessonId"
            JOIN learning_unit u ON u.id = l."unitId"
            JOIN learning_level lv ON lv.id = u."levelId"
          WHERE lv.name = $1 AND s.type = 'blank') AS total_blanks`,
      [lvl],
    );
    const totalWords = Number(totalRows?.[0]?.total_words ?? 0);
    const totalBlanks = Number(totalRows?.[0]?.total_blanks ?? 0);

    const vocabRows = await this.dataSource.query(
      `SELECT count(DISTINCT (eh.evaluation_result->>'word_id')) AS correct_words
       FROM evaluation_histories eh
       WHERE eh.user_id = $1
         AND eh.evaluation_type = 'LEARNING'
         AND eh.step_type = 'vocabulary'
         AND (eh.evaluation_result->>'correct') = 'true'
         AND eh.evaluation_result->>'word_id' IS NOT NULL
         AND (eh.evaluation_result->>'word_id') IN (
           SELECT w.id::text FROM learning_word w
             JOIN learning_content c ON c.id = w."contentId"
             JOIN learning_lesson l ON l.id = c."lessonId"
             JOIN learning_unit u ON u.id = l."unitId"
             JOIN learning_level lv ON lv.id = u."levelId"
           WHERE lv.name = $2)`,
      [userId, lvl],
    );
    const correctWords = Number(vocabRows?.[0]?.correct_words ?? 0);

    const blankRows = await this.dataSource.query(
      `SELECT count(DISTINCT (
           (eh.evaluation_result->>'lesson_id') || ':' || (eh.evaluation_result->>'blank_index')
         )) AS correct_blanks
       FROM evaluation_histories eh
       WHERE eh.user_id = $1
         AND eh.evaluation_type = 'LEARNING'
         AND eh.step_type = 'blank'
         AND (eh.evaluation_result->>'correct') = 'true'
         AND eh.evaluation_result->>'blank_index' IS NOT NULL
         AND (eh.evaluation_result->>'lesson_id') IN (
           SELECT l.id::text FROM learning_lesson l
             JOIN learning_unit u ON u.id = l."unitId"
             JOIN learning_level lv ON lv.id = u."levelId"
           WHERE lv.name = $2)`,
      [userId, lvl],
    );
    const correctBlanks = Number(blankRows?.[0]?.correct_blanks ?? 0);

    const vocabAccuracy =
      totalWords > 0 ? Math.min(100, Math.round((correctWords / totalWords) * 100)) : 0;
    const grammarTab1Score =
      totalBlanks > 0 ? Math.min(100, Math.round((correctBlanks / totalBlanks) * 100)) : 0;
    return { vocabAccuracy, grammarTab1Score };
  }

  // async assessSpeak(dto: SpeakEvaluationDto, file: Express.Multer.File) {
  //   if (!file) throw new BadRequestException('Audio file is required');
  //   if (!dto.referenceText)
  //     throw new BadRequestException('referenceText is required for scripted speak');

  //   const filePath = file.path;
  //   try {
  //     const wavMeta = filePath
  //       ? await getWavMetaFromPath(filePath)
  //       : getWavMetaFromBuffer(file.buffer);
  //     this.logger.log(
  //       `[EvalSpeak] audio_bytes=${file.size} duration_ms=${wavMeta.durationMs} sampleRate=${wavMeta.sampleRate}`,
  //     );

  //     const azure = await this.azureService.assess({
  //       audioPath: filePath,
  //       audioBuffer: filePath ? undefined : file.buffer,
  //       mode: EvaluationModeEnum.SCRIPTED,
  //       referenceText: dto.referenceText,
  //       sampleRate: wavMeta.sampleRate,
  //     });

  //     const paEval = evaluatePronunciationByMode('SCRIPTED', azure.raw, dto.referenceText);
  //     const recognizedText = getRecognizedText(azure.raw);
  //     const finalScore = paEval.pa_avg.pron_score;
  //     const mappedLevel = mappingLevel(finalScore);

  //     const issues = extractPronunciationIssues(azure.raw);
  //     const attempts = await this.collectSpeakAttemptsFolder({
  //       userId: dto.userId,
  //       lessonId: dto.lessonId,
  //       wordId: dto.wordId,
  //       referenceText: dto.referenceText,
  //       current: { recognizedText: recognizedText ?? '', issues },
  //     });
  //     const comment = await this.evaluateSpeakFeedbackWithOpenAI({ attempts });
  //     const evaluationResult = {
  //       ...paEval,
  //       gpt_eval: {
  //         comment,
  //         issues,
  //         attempts: attempts.length,
  //       },
  //     } as Record<string, unknown>;

  //     const history = this.buildEvaluationHistory(
  //       {
  //         userId: dto.userId,
  //         lessonId: dto.lessonId,
  //         evaluationType: EvaluationTypeEnum.SPEAK,
  //         mode: EvaluationModeEnum.SCRIPTED,
  //         recognizedText,
  //         audioFileName: file.originalname,
  //         finalScore,
  //         mappedLevel,
  //         paEval,
  //         azureRaw: azure.raw,
  //       },
  //       {
  //         wordId: dto.wordId,
  //         referenceText: dto.referenceText,
  //         evaluationResult,
  //       }, // extra
  //     );

  //     this.fireAndForgetSave(history, dto.userId, dto.lessonId);

  //     return {
  //       success: true,
  //       message: API_MESSAGE.CREATE_SUCCESS,
  //       data: {
  //         evaluationType: EvaluationTypeEnum.SPEAK,
  //         evaluationResult,
  //         mappedLevel,
  //         rawAssessmentResponse: azure.raw,
  //       },
  //     };
  //   } finally {
  //     await safeUnlink(filePath);
  //   }
  // }

  // async assessSpeakFolderStream(
  //   dto: SpeakEvaluationFolderDto,
  //   file: Express.Multer.File,
  //   stream: {
  //     onEvaluation: (payload: {
  //       evaluationType: EvaluationTypeEnum;
  //       evaluationResult: Record<string, unknown>;
  //       mappedLevel: Level;
  //       rawAssessmentResponse: unknown;
  //     }) => void;
  //     onCommentToken: (token: string) => void;
  //     onCommentDone: (payload: {
  //       comment: string;
  //       evaluationResult: Record<string, unknown>;
  //     }) => void;
  //   },
  // ) {
  //   if (!file) throw new BadRequestException('Audio file is required');
  //   if (!dto.referenceText)
  //     throw new BadRequestException('referenceText is required for scripted speak');

  //   const filePath = file.path;
  //   try {
  //     const wavMeta = filePath
  //       ? await getWavMetaFromPath(filePath)
  //       : getWavMetaFromBuffer(file.buffer);
  //     this.logger.log(
  //       `[EvalSpeak] audio_bytes=${file.size} duration_ms=${wavMeta.durationMs} sampleRate=${wavMeta.sampleRate}`,
  //     );

  //     const azure = await this.azureService.assess({
  //       audioPath: filePath,
  //       audioBuffer: filePath ? undefined : file.buffer,
  //       mode: EvaluationModeEnum.SCRIPTED,
  //       referenceText: dto.referenceText,
  //       sampleRate: wavMeta.sampleRate,
  //     });

  //     const paEval = evaluatePronunciationByMode('SCRIPTED', azure.raw, dto.referenceText);
  //     const recognizedText = getRecognizedText(azure.raw);
  //     const finalScore = paEval.pa_avg.pron_score;
  //     const mappedLevel = mappingLevel(finalScore);
  //     const issues = extractPronunciationIssues(azure.raw);
  //     const attempts = await this.collectSpeakAttemptsFolder({
  //       userId: dto.userId,
  //       lessonId: null,
  //       folderId: dto.folderId,
  //       wordId: dto.wordId,
  //       referenceText: dto.referenceText,
  //       current: { recognizedText: recognizedText ?? '', issues },
  //     });

  //     const evaluationResultBase = {
  //       ...paEval,
  //       gpt_eval: {
  //         comment: '',
  //         issues,
  //         attempts: attempts.length,
  //       },
  //     } as Record<string, unknown>;

  //     stream.onEvaluation({
  //       evaluationType: EvaluationTypeEnum.SPEAK,
  //       evaluationResult: toIntDeep(evaluationResultBase),
  //       mappedLevel,
  //       rawAssessmentResponse: this.formatAssessmentResponse({
  //         paEval: toIntDeep(paEval),
  //         azureRaw: toIntDeep(azure.raw),
  //       }),
  //     });

  //     const comment = await this.streamSpeakFeedbackWithOpenAI({
  //       attempts,
  //       onToken: stream.onCommentToken,
  //     });

  //     const evaluationResult = {
  //       ...paEval,
  //       gpt_eval: {
  //         comment,
  //         issues,
  //         attempts: attempts.length,
  //       },
  //     } as Record<string, unknown>;
  //     const evaluationResultInt = toIntDeep(evaluationResult);
  //     const paEvalInt = toIntDeep(paEval);
  //     const azureRawInt = toIntDeep(azure.raw);

  //     const history = this.buildEvaluationHistory(
  //       {
  //         userId: dto.userId,
  //         lessonId: Number(dto.folderId),
  //         evaluationType: EvaluationTypeEnum.SPEAK,
  //         mode: EvaluationModeEnum.SCRIPTED,
  //         recognizedText,
  //         audioFileName: file.originalname,
  //         finalScore,
  //         mappedLevel,
  //         paEval: paEvalInt,
  //         azureRaw: azureRawInt,
  //       },
  //       {
  //         wordId: dto.wordId,
  //         referenceText: dto.referenceText,
  //         evaluationResult: evaluationResultInt,
  //       },
  //     );

  //     this.fireAndForgetSave(history, dto.userId, Number(dto.folderId));

  //     stream.onCommentDone({ comment, evaluationResult: evaluationResultInt });
  //   } finally {
  //     await safeUnlink(filePath);
  //   }
  // }

  async assessSpeakStream(
    dto: SpeakEvaluationDto,
    file: Express.Multer.File,
    stream: {
      onEvaluation: (payload: {
        evaluationType: EvaluationTypeEnum;
        mappedLevel: Level;
        rawAssessmentResponse: unknown;
      }) => void;
      onCommentToken: (token: string) => void;
      onCommentDone: (payload: {
        comment: string;
        evaluationResult: Record<string, unknown>;
      }) => void;
    },
  ) {
    const speakContent = dto.lessonId
      ? await this.speaksService.getWordIntoLessonById(dto.lessonId, dto.wordId)
      : null;

    const referenceText = dto.referenceText ?? speakContent?.content ?? 'default reference text';

    if (!file) throw new BadRequestException('Audio file is required');
    if (!referenceText)
      throw new BadRequestException('referenceText is required for scripted speak');

    const filePath = file.path;
    try {
      const wavMeta = filePath
        ? await getWavMetaFromPath(filePath)
        : getWavMetaFromBuffer(file.buffer);

      const azure = await this.azureService.assess({
        audioPath: filePath,
        audioBuffer: filePath ? undefined : file.buffer,
        mode: EvaluationModeEnum.SCRIPTED,
        referenceText: referenceText,
        sampleRate: wavMeta.sampleRate,
      });

      const recognizedText = getRecognizedText(azure.raw);

      // const detectedLanguage = this.detectiveLanguageService.detect(recognizedText);
      // if (detectedLanguage.language !== 'en') {
      //   throw new BadRequestException(
      //     `Detected language is not English: ${detectedLanguage.language}`,
      //   );
      // }

      const paEval = evaluatePronunciationByMode('SCRIPTED', azure.raw, referenceText);

      const finalScore = Math.round(Number(paEval.raw_best.pron_score) ?? 0);
      const mappedLevel = mappingLevel(finalScore);

      const issues = extractPronunciationIssues(azure.raw);
      const attempts = await this.collectSpeakAttemptsFolder({
        userId: dto.userId,
        lessonId: dto.lessonId,
        folderId: null,
        wordId: dto.wordId,
        referenceText: referenceText,
        current: { recognizedText: recognizedText ?? '', issues },
      });

      const paEvalInt = toIntDeep(paEval);
      const azureRawInt = toIntDeep(azure.raw);
      const evaluationFormat = this.formatAssessmentResponse({
        paEval: paEvalInt,
        azureRaw: azureRawInt,
      });

      stream.onEvaluation({
        evaluationType: EvaluationTypeEnum.SPEAK,
        mappedLevel,
        rawAssessmentResponse: evaluationFormat,
      });

      const minimal = buildMinimalPronunciation(azure.raw);
      const comment = await this.streamSpeakFeedbackWithOpenAI({
        userId: dto.userId,
        minimal,
        onToken: stream.onCommentToken,
      });
      const evaluationResult = {
        ...evaluationFormat,
        gpt_eval: {
          comment,
          issues,
          attempts: attempts.length,
        },
      } as Record<string, unknown>;
      const evaluationResultInt = toIntDeep(evaluationResult);

      if (dto.lessonId) {
        const scoreMap = new Map(evaluationFormat.scores.map((score) => [score.key, score.score]));
        const history = this.buildEvaluationHistory(
          {
            userId: dto.userId,
            lessonId: dto.lessonId,
            evaluationType: EvaluationTypeEnum.SPEAK,
            mode: EvaluationModeEnum.SCRIPTED,
            recognizedText,
            audioFileName: file.originalname,
            finalScore,
            fluencyScore: scoreMap.get('fluency_score') ?? 0,
            pronunciationScore: scoreMap.get('pron_score') ?? 0,
            prosodyScore: scoreMap.get('prosody_score') ?? 0,
            commScore: scoreMap.get('comm_score') ?? 0,
            mappedLevel,
            paEval: evaluationResult,
            azureRaw: null,
          },
          {
            wordId: dto.wordId,
            referenceText: referenceText,
          },
        );
        await this.speaksService.saveSpeakPractice(dto.userId, dto.lessonId, dto.wordId);
        if (!dto.referenceText) {
          this.fireAndForgetSave(history, dto.userId, dto.lessonId, dto.wordId);
        }
      }
      stream.onCommentDone({ comment, evaluationResult: evaluationResultInt });
    } catch (error) {
      this.logger.error(
        `[EvalSpeak] Assessment failed: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? (error.stack ?? error.message) : String(error),
      );
      throw new BadRequestException(
        `Assessment failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.logger.warn(`[EvalSpeak] keep_uploaded_file_for_debug path=${filePath}`);
      // await safeUnlink(filePath);
    }
  }

  async assessRoleplay(dto: RoleplayEvaluationDto, file: Express.Multer.File) {
    if (!file) throw new BadRequestException('Audio file is required');

    const filePath = file.path;
    try {
      const wavMeta = filePath
        ? await getWavMetaFromPath(filePath)
        : getWavMetaFromBuffer(file.buffer);
      this.logger.log(
        `[EvalRoleplay] audio_bytes=${file.size} duration_ms=${wavMeta.durationMs} sampleRate=${wavMeta.sampleRate}`,
      );

      const azure = await this.azureService.assess({
        audioPath: filePath,
        audioBuffer: filePath ? undefined : file.buffer,
        mode: EvaluationModeEnum.UNSCRIPTED,
        sampleRate: wavMeta.sampleRate,
      });

      const recognizedText = getRecognizedText(azure.raw);
      // const detectedLanguage = this.detectiveLanguageService.detect(recognizedText);
      // if (detectedLanguage.language !== 'en') {
      //   throw new BadRequestException(
      //     `Detected language is not English: ${detectedLanguage.language}`,
      //   );
      // }
      const paEval = evaluatePronunciationByMode('UNSCRIPTED', azure.raw);
      const finalScore = Math.round(Number(paEval.raw_best.pron_score) ?? 0);
      const mappedLevel = mappingLevel(finalScore);

      const gptEval = await this.evaluateRoleplayWithOpenAI({
        userAnswer: recognizedText,
      });
      const evaluationResult = {
        ...paEval,
        gpt_eval: gptEval,
      } as Record<string, unknown>;
      const evaluationResultInt = toIntDeep(evaluationResult);
      const paEvalInt = toIntDeep(paEval);
      const azureRawInt = toIntDeep(azure.raw);
      const formattedAssessmentResponse = this.formatAssessmentResponse({
        paEval: paEvalInt,
        gptEval,
        azureRaw: azureRawInt,
      });

      const scoreMap = new Map(
        formattedAssessmentResponse.scores.map((score) => [score.key, score.score]),
      );
      const history = this.buildEvaluationHistory(
        {
          userId: dto.userId,
          lessonId: dto.lessonId,
          evaluationType: EvaluationTypeEnum.ROLEPLAY,
          mode: EvaluationModeEnum.UNSCRIPTED,
          recognizedText,
          audioFileName: file.originalname,
          finalScore,
          fluencyScore: scoreMap.get('fluency_score') ?? 0,
          pronunciationScore: scoreMap.get('pron_score') ?? 0,
          prosodyScore: scoreMap.get('prosody_score') ?? 0,
          commScore: scoreMap.get('comm_score') ?? 0,
          mappedLevel,
          paEval: formattedAssessmentResponse,
          azureRaw: null,
        },
        {
          evaluationResult: null,
        },
      );

      this.fireAndForgetSave(
        history,
        dto.userId,
        dto.lessonId,
        null,
        EvaluationTypeEnum.ROLEPLAY,
        dto.progressId,
      );
      return {
        success: true,
        message: API_MESSAGE.CREATE_SUCCESS,
        data: {
          comment: gptEval.comment,
          finalScore: finalScore,
          evaluationType: EvaluationTypeEnum.ROLEPLAY,
          evaluationResult: evaluationResultInt,
          mappedLevel,
          rawAssessmentResponse: formattedAssessmentResponse,
        },
      };
    } finally {
      await safeUnlink(filePath);
    }
  }

  async assessDemo(dto: DemoEvaluationDto, file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Audio file is required');
    }

    const filePath = file.path;
    try {
      const wavMeta = filePath
        ? await getWavMetaFromPath(filePath)
        : getWavMetaFromBuffer(file.buffer);
      this.logger.log(
        `[EvalDemo] audio_bytes=${file.size} duration_ms=${wavMeta.durationMs} sampleRate=${wavMeta.sampleRate} mimetype=${file.mimetype} originalname=${file.originalname}`,
      );

      const azure = await this.azureService.assess({
        audioPath: filePath,
        audioBuffer: filePath ? undefined : file.buffer,
        mode: EvaluationModeEnum.UNSCRIPTED,
        sampleRate: wavMeta.sampleRate,
      });

      this.logger.log(
        `[EvalDemo] azure_ok recognitionStatus=${(azure.raw as { RecognitionStatus?: string })?.RecognitionStatus ?? 'unknown'} offset=${(azure.raw as { Offset?: number })?.Offset ?? 'n/a'} duration=${(azure.raw as { Duration?: number })?.Duration ?? 'n/a'}`,
      );

      const recognizedText = getRecognizedText(azure.raw);
      // const detectedLanguage = this.detectiveLanguageService.detect(recognizedText);
      // if (detectedLanguage.language !== 'en') {
      //   throw new BadRequestException(
      //     `Detected language is not English: ${detectedLanguage.language}`,
      //   );
      // }
      const paEval = evaluatePronunciationByMode('UNSCRIPTED', azure.raw);
      const finalScore = Math.round(Number(paEval.raw_best.pron_score) ?? 0);
      const gptEval = await this.evaluateRoleplayWithOpenAI({
        userAnswer: recognizedText,
      });
      const evaluationResult = {
        ...paEval,
        gpt_eval: gptEval,
      } as Record<string, unknown>;
      const evaluationResultInt = toIntDeep(evaluationResult);
      const paEvalInt = toIntDeep(paEval);
      const azureRawInt = toIntDeep(azure.raw);
      const formattedAssessmentResponse = this.formatAssessmentResponse({
        paEval: paEvalInt,
        gptEval,
        azureRaw: azureRawInt,
      });

      const scoreMap = new Map(
        formattedAssessmentResponse.scores.map((score) => [score.key, score.score]),
      );
      const history = this.buildEvaluationHistory(
        {
          userId: dto.userId,
          evaluationType: EvaluationTypeEnum.DEMO,
          mode: EvaluationModeEnum.UNSCRIPTED,
          recognizedText,
          audioFileName: file.originalname,
          finalScore,
          fluencyScore: scoreMap.get('fluency_score') ?? 0,
          pronunciationScore: scoreMap.get('pron_score') ?? 0,
          prosodyScore: scoreMap.get('prosody_score') ?? 0,
          commScore: scoreMap.get('comm_score') ?? 0,
          mappedLevel: null,
          paEval: formattedAssessmentResponse,
          azureRaw: null,
        },
        {
          evaluationResult: formattedAssessmentResponse,
        },
      );

      this.fireAndForgetSave(history, dto.userId, 0);

      return {
        success: true,
        message: API_MESSAGE.CREATE_SUCCESS,
        data: {
          evaluationType: EvaluationTypeEnum.DEMO,
          evaluationResult: evaluationResultInt,
          rawAssessmentResponse: formattedAssessmentResponse,
        },
      };
    } finally {
      await safeUnlink(filePath);
    }
  }

  async getEvaluationSnapshot(userId: string, level?: number | null) {
    // Bug 2026-06-11: khi truyền `level` (màn Home), điểm Skill + totalScore phải
    // theo ĐÚNG level hiện tại (đổi A1→B1 thì hiện điểm B1; level mới chưa học →
    // 0). Trước đây luôn đọc summary GLOBAL (user_evaluation_summaries, gộp EMA
    // mọi level) → đổi level không đổi điểm. Per-level: GỘP lesson-summary của
    // các lesson thuộc level đó (đã có dimensions/điểm sẵn — KHÔNG đụng pipeline
    // EMA, KHÔNG migration). Bỏ qua giá trị 0 (NULLIF) theo triết lý missingIfZero
    // (tab chưa luyện = thiếu, không kéo điểm xuống). KHÔNG truyền level → giữ
    // hành vi GLOBAL cũ (vd màn progress-path trend tuần/tháng).
    if (level != null) {
      return this.getLevelScopedSnapshot(userId, level);
    }
    const overallUserEvaluation = await this.evalutionHistoryService.findOneUserSummary(userId);

    const dimensions = (overallUserEvaluation?.dimensions ?? {}) as {
      pronunciation?: number;
      fluency?: number;
      vocabulary?: number;
      grammar?: number;
      communication?: number;
      trend?: {
        previous?: { totalScore?: number | null };
        delta?: { totalScore?: number | null };
      };
    };
    const averageSkillScores = [
      { skill: 'pronunciation', score: dimensions.pronunciation ?? 0 },
      { skill: 'fluency', score: dimensions.fluency ?? 0 },
      { skill: 'vocabulary', score: dimensions.vocabulary ?? 0 },
      { skill: 'grammar', score: dimensions.grammar ?? 0 },
      { skill: 'communication', score: dimensions.communication ?? 0 },
    ];
    const totalScoreCurrent = overallUserEvaluation?.totalScore ?? 0;
    const totalScoreDelta = dimensions.trend?.delta?.totalScore ?? null;

    return {
      currentLevel: overallUserEvaluation?.mappedLevel ?? null,
      averageSkillScores,
      totalScoreCurrent,
      totalScoreDelta,
    };
  }

  /**
   * Bug 2026-06-11 — snapshot điểm Skill + totalScore THEO LEVEL hiện tại.
   * Gộp `lesson_evaluation_summaries` của các lesson thuộc `level` (join
   * learning_lesson). AVG bỏ qua 0 (NULLIF) → tab chưa luyện không kéo điểm.
   * Level chưa có dữ liệu → mọi điểm = 0 (đúng ngữ nghĩa "theo level mới").
   */
  private async getLevelScopedSnapshot(userId: string, level: number) {
    // Level của mỗi lesson-summary nằm ở 3 bảng nội dung KHÁC nhau:
    //   - LEARNING (vocab/grammar): learning_lesson.level
    //   - SPEAK (pronunciation/fluency): speak."levelId"
    //   - ROLEPLAY (communication): roleplay."levelId"
    // id KHÔNG cùng id-space (1 lesson_id có thể trùng giữa speak & roleplay) →
    // resolve level theo ƯU TIÊN: learning_lesson (LearnPath mọi tab) → speak nếu
    // có speak_score → roleplay nếu có roleplay_score → fallback. (Bug 2026-06-11
    // bản đầu chỉ join learning_lesson nên MẤT điểm Speak/RolePlay.)
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `WITH scoped AS (
         SELECT les.dimensions, les.total_evaluation_score, les.updated_at,
           -- 2026-06-13: resolve level theo LOẠI SCORE của chính dòng đó TRƯỚC,
           -- KHÔNG ưu tiên mù theo ll.id. id-space của learning_lesson / speak /
           -- roleplay TRÙNG nhau (vd roleplay 31 = lesson 1 level 1, NHƯNG cũng
           -- tồn tại learning_lesson 31 level 2) → dòng roleplay 31 (chỉ có
           -- roleplay_score) trước đây bị gán nhầm LEARN:2 → Home communication
           -- của level 1 = 0. Giờ: có learning_score → learning; có roleplay_score
           -- → roleplay; có speak_score → speak; rồi mới fallback theo bảng tồn tại.
           -- Dùng > 0 (KHÔNG phải IS NOT NULL): updateLessonSummary ghi MỌI dòng
           -- với speak_score & roleplay_score MẶC ĐỊNH = 0 (chỉ 1 cái là điểm
           -- thật). IS NOT NULL → dòng SPEAK (rp_score=0) bị gán nhầm sang level
           -- của roleplay trùng id. Loại của dòng = score THỰC > 0.
           CASE
             WHEN les.learning_score > 0 AND ll.id IS NOT NULL THEN ll.level
             WHEN les.roleplay_score > 0 AND rp.id IS NOT NULL THEN rp."levelId"
             WHEN les.speak_score > 0 AND sp.id IS NOT NULL THEN sp."levelId"
             WHEN ll.id IS NOT NULL THEN ll.level
             WHEN rp.id IS NOT NULL THEN rp."levelId"
             WHEN sp.id IS NOT NULL THEN sp."levelId"
           END AS lvl
         FROM lesson_evaluation_summaries les
         LEFT JOIN learning_lesson ll ON ll.id = les.lesson_id
         LEFT JOIN speak sp ON sp.id = les.lesson_id
         LEFT JOIN roleplay rp ON rp.id = les.lesson_id
         WHERE les.user_id = $1
       )
       SELECT
         COALESCE(ROUND(AVG(NULLIF((dimensions->>'pronunciation')::numeric, 0))), 0)  AS pronunciation,
         COALESCE(ROUND(AVG(NULLIF((dimensions->>'fluency')::numeric, 0))), 0)        AS fluency,
         COALESCE(ROUND(AVG(NULLIF((dimensions->>'vocabulary')::numeric, 0))), 0)     AS vocabulary,
         COALESCE(ROUND(AVG(NULLIF((dimensions->>'grammar')::numeric, 0))), 0)        AS grammar,
         COALESCE(ROUND(AVG(NULLIF((dimensions->>'communication')::numeric, 0))), 0)  AS communication,
         COALESCE(ROUND(AVG(NULLIF(total_evaluation_score, 0))::numeric, 0), 0)       AS total_score,
         COUNT(*)                                                                      AS n
       FROM scoped WHERE lvl = $2`,
      [userId, level],
    );
    const r = rows?.[0] ?? {};
    const num = (v: unknown) => Number(v ?? 0);

    // Bug 2026-06-11 (check công thức): VOCAB/GRAMMAR là điểm theo ITEM (đúng/sai)
    // → phải dùng ĐỘ PHỦ level (computeLearningMetricsByLevel: DISTINCT item đúng /
    // TỔNG item của level) — KHÔNG dùng avg per-lesson (1 bài làm đúng = 100% bài
    // đó nhưng chỉ phủ vài % level → KHÔNG được 100). PRONUNCIATION/FLUENCY/
    // COMMUNICATION là điểm CHẤT LƯỢNG (Speak/RolePlay) → avg per-level hợp lý.
    const coverage = await this.computeLearningMetricsByLevel(userId);
    const pronunciation = num(r.pronunciation);
    const fluency = num(r.fluency);
    const communication = num(r.communication);
    const vocabulary = Number(coverage.vocabAccuracy ?? 0);
    const grammar = Number(coverage.grammarTab1Score ?? 0);
    // 2026-06-12: total PER-LEVEL (hiển thị Home) TÍNH CẢ skill=0 (countZeroAsScore)
    // → kỹ năng CHƯA HỌC (vd vocab/grammar coverage=0) KÉO tổng xuống, phản ánh thật
    // (tránh "điểm tổng ảo" cao do pron/flu cao mà vocab/grammar=0 bị loại).
    const totalScoreCurrent = Math.round(
      calculateOverallFromDimensions(
        {
          pronunciation,
          fluency,
          vocabulary,
          grammar,
          communication,
        },
        { countZeroAsScore: true },
      ),
    );
    // 2026-06-14 (Mục 1 audit): delta = thay đổi TỔNG Home giữa 2 PHIÊN (snapshot
    // tại ranh giới phiên), KHÔNG phải proxy per-lesson trend cũ (hiện ↓10 dù tổng
    // thật +37). Đọc từ user_level_score_snapshot; null khi chưa có phiên trước.
    const snap = await this.dataSource
      .getRepository(UserLevelScoreSnapshot)
      .findOne({ where: { userId, level } })
      .catch(() => null); // bảng có thể chưa tồn tại trong cửa sổ deploy → Home không vỡ
    const totalScoreDelta =
      snap && snap.totalDelta != null ? Math.round(Number(snap.totalDelta)) : null;
    return {
      currentLevel: level,
      averageSkillScores: [
        { skill: 'pronunciation', score: pronunciation },
        { skill: 'fluency', score: fluency },
        { skill: 'vocabulary', score: vocabulary },
        { skill: 'grammar', score: grammar },
        { skill: 'communication', score: communication },
      ],
      totalScoreCurrent,
      totalScoreDelta,
    };
  }

  private calculateWeightedTabScore(tabs: {
    learningScore?: number | null;
    speakScore?: number | null;
    roleplayScore?: number | null;
  }) {
    const entries = [
      { value: tabs.learningScore, weight: 0.4 },
      { value: tabs.speakScore, weight: 0.35 },
      { value: tabs.roleplayScore, weight: 0.25 },
    ].filter((item) => typeof item.value === 'number');

    if (entries.length === 0) return 0;

    const totalWeight = entries.reduce((sum, item) => sum + item.weight, 0);
    if (totalWeight <= 0) return 0;

    return (
      entries.reduce((sum, item) => sum + (item.value as number) * item.weight, 0) / totalWeight
    );
  }

  private clampPercent(value: number): number {
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(100, Math.round(value)));
  }

  private getLevelMaxScore(level: Level): number {
    const levelMaxScoreRange: Partial<Record<Level, number>> = {
      [Level.A1]: 32,
      [Level.A2]: 48,
      [Level.B1]: 64,
      [Level.B2]: 78,
      [Level.C1]: 91,
      [Level.C2]: 100,
    };
    return levelMaxScoreRange[level] ?? 100;
  }

  private calculateLevelProgressPercent(params: {
    totalScoreCurrent: number;
    currentLevel: Level;
    learningCompletionPercent: number;
  }): number {
    const scorePercent = this.clampPercent(
      (params.totalScoreCurrent / this.getLevelMaxScore(params.currentLevel)) * 100,
    );
    // 2026-06-12: 80% bài (tịnh tiến) + 20% điểm (đồng bộ display progresLevel).
    return this.clampPercent(params.learningCompletionPercent * 0.8 + scorePercent * 0.2);
  }

  /**
   * Read a 0-100 score from a roleplay agent's persisted `summaryFeedback`
   * blob (`history_roleplay_livekit.summaryFeedback`). Returns `null` when the
   * field is missing/invalid so callers can fall back to the legacy
   * `evaluation_histories.gpt_eval` path (without defaulting silently to 0,
   * which previously gave home grammar/vocab/communication a hard zero).
   */
  private getFeedbackScore(
    feedback: Record<string, unknown> | null | undefined,
    key: 'grammar_score' | 'vocab_score' | 'comm_score',
  ): number | null {
    if (!feedback) return null;
    const raw = feedback[key];
    if (typeof raw !== 'number' || Number.isNaN(raw)) return null;
    return Math.max(0, Math.min(100, Math.round(raw)));
  }

  /**
   * Fold one pronunciation SOURCE's per-utterance history into a single EMA
   * value (PRD §6.1, alpha=0.3) using time-cluster sessions. Per-utterance rows
   * of the same lesson within `gapMs` (default 30 min) collapse into ONE session
   * (averaged), so a long practice burst contributes exactly one EMA step —
   * never letting a single session dominate, nor letting a late-day burst get
   * diluted by the day's earlier mistakes (the "end-of-day dilution" failure
   * mode of day-grouping). Stateless / idempotent: re-folds the full history on
   * every refresh, so the per-utterance `refresh-user-summary` calls converge to
   * the same number regardless of how many times they fire.
   */
  private foldPaSourceEMA(
    rows: EvaluationHistory[],
    type: EvaluationTypeEnum,
    pick: 'pron' | 'fluency' | 'prosody',
  ): number {
    const signals = clusterSessionSignals(
      rows
        .filter((r) => r.evaluationType === type)
        .map((r) => ({
          partition: `${type}|${r.lessonId ?? 'na'}`,
          t: new Date(r.createdAt).getTime(),
          value: extractPaAvg(r)[pick],
        })),
    );
    return foldSessionEMA(signals);
  }

  /**
   * Fold the LiveKit roleplay agent's holistic per-session scores
   * (`history_roleplay_livekit.summaryFeedback.{grammar_score|vocab_score|comm_score}`)
   * into a single EMA value. Each row IS one true roleplay session, so no
   * time-cluster is needed — one row = one EMA step. Preserves the Bug-B fix
   * (prefer summaryFeedback over the always-0 `evaluation_histories.gpt_eval`),
   * now smoothed across sessions instead of taking only the latest.
   */
  private foldRoleplayFeedbackEMA(
    rpHistories: HistoryRoleplayLivekit[],
    key: 'grammar_score' | 'vocab_score' | 'comm_score',
  ): number {
    const signals: SessionSignal[] = [];
    for (const h of rpHistories) {
      const v = this.getFeedbackScore(
        (h.summaryFeedback ?? null) as Record<string, unknown> | null,
        key,
      );
      if (v === null) continue;
      signals.push({ t: new Date(h.updatedAt).getTime(), value: v });
    }
    return foldSessionEMA(signals);
  }

  /**
   * Trigger a refresh of `user_evaluation_summaries` for a user — the
   * source-of-truth for the Home-screen skill scores. The LiveKit
   * roleplay/learnpath agents write `evaluation_histories` via direct SQL
   * (bypassing the REST `assessRoleplay` path that normally fires
   * `afterEvaluationHistorySaved`), so without this call the home dimensions
   * stay frozen at the last REST-driven snapshot. Best-effort callers (the
   * agents) catch / log failures.
   *
   * 2026-06-03: added together with `/internal/evaluation/refresh-user-summary`
   * to fix "Home skill scores stuck at 0" after LiveKit-only roleplay sessions.
   */
  async refreshUserSummary(userId: string): Promise<void> {
    await this.updateOverallUserSummary(userId);
  }

  /**
   * Tính lại điểm Home khi user RESET 1 phần (Learning/Speak/RolePlay) — các path
   * reset xoá raw `evaluation_histories` nhưng KHÔNG đụng `user_evaluation_summaries`
   * → Home đọc giá trị cũ (stale, vd vocab vẫn 100 dù đã xoá bài). Listener này
   * recompute từ raw còn lại → điểm tụt đúng. Dùng event (thay vì inject trực tiếp)
   * để tránh circular-dep giữa EvaluationModule ↔ Speaks/History/User.
   * Best-effort: nuốt lỗi để không làm vỡ luồng reset.
   */
  @OnEvent('user.summary.recompute', { async: true })
  async handleUserSummaryRecompute(payload: { userId?: string }): Promise<void> {
    const userId = payload?.userId;
    if (!userId) return;
    try {
      await this.refreshUserSummary(userId);
    } catch (err) {
      this.logger.error(
        `handleUserSummaryRecompute failed for ${userId}: ${String(err)}`,
        'EvaluationService',
      );
    }
  }

  /**
   * Public wrapper to (re)compute the per-lesson summary on demand. Best-effort.
   * 2026-06-12 (Home communication = 0): the LiveKit RolePlay agent writes
   * history_roleplay_livekit DIRECTLY (bypass backend) so `afterEvaluationHistorySaved`
   * — the only caller of updateLessonSummary — never fires for roleplay sessions.
   * Result: lesson_evaluation_summaries has NO roleplay row → getLevelScopedSnapshot
   * (Home per-level) averages communication over learning/speak rows only = 0.
   * The roleplay-result choke-point emits `lesson.summary.recompute` to populate it.
   */
  async refreshLessonSummary(userId: string, lessonId: number): Promise<void> {
    if (!userId || !lessonId) return;
    await this.updateLessonSummary(userId, lessonId);
  }

  /**
   * Mục 1 (2026-06-14): chốt SNAPSHOT tổng điểm Home (per-level của user) tại RANH
   * GIỚI PHIÊN học (lúc xem màn Kết quả). Delta "↑N/↓N" trên Home = tổng hiện tại
   * − tổng phiên trước. CHỈ ghi khi tổng THỰC SỰ đổi → xem lại màn Kết quả nhiều
   * lần KHÔNG reset delta về 0. Best-effort. Gọi từ recompute handler + các endpoint
   * result (Learning/Speak/RolePlay/Overall) — mỗi cái là 1 lần "kết thúc 1 tab".
   */
  async snapshotHomeTotal(userId: string): Promise<void> {
    if (!userId) return;
    try {
      const profRows = await this.dataSource.query(
        // profiles.level là enum (level_enum) — value '1'..'6'; cast enum→text→int.
        `SELECT COALESCE(level, current_level)::text::int AS lvl FROM profiles WHERE user_id = $1 LIMIT 1`,
        [userId],
      );
      const level = Number(profRows?.[0]?.lvl ?? 0);
      if (!level) return;
      // Tổng Home per-level hiện tại (cùng công thức getLevelScopedSnapshot).
      const snapshot = await this.getLevelScopedSnapshot(userId, level);
      const current = Math.round(Number(snapshot.totalScoreCurrent ?? 0));
      const repo = this.dataSource.getRepository(UserLevelScoreSnapshot);
      const existing = await repo.findOne({ where: { userId, level } });
      if (!existing) {
        // Lần đầu → chưa có phiên trước → delta null (FE ẩn chip).
        await repo.save(repo.create({ userId, level, totalScore: current, totalDelta: null }));
        return;
      }
      // Delta theo RANH GIỚI PHIÊN (2026-06-14): baseline = tổng Home ở phiên
      // học TRƯỚC; delta = tổng hiện tại − baseline. Phân biệt phiên bằng time-gap:
      //  • gap ≥ 10' (phiên MỚI) → baseline = tổng phiên trước (existing.totalScore)
      //    → phiên KHÔNG đổi total ⇒ delta = 0 (không còn hiện delta cũ stale).
      //  • gap < 10' (cùng phiên, result/overall/event gọi snapshot nhiều lần)
      //    → GIỮ baseline cũ (= prevTotal − prevDelta) → delta không nhảy về 0
      //    giữa các lần gọi (chống flicker). Suy baseline từ total−delta nên KHÔNG
      //    cần thêm cột.
      const SESSION_GAP_MS = 10 * 60 * 1000;
      const prevTotal = Math.round(Number(existing.totalScore ?? 0));
      const prevDelta = existing.totalDelta == null ? 0 : Math.round(Number(existing.totalDelta));
      const lastAt = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
      const gapMs = lastAt ? Date.now() - lastAt : Number.MAX_SAFE_INTEGER;
      const baseline = gapMs >= SESSION_GAP_MS ? prevTotal : prevTotal - prevDelta;
      existing.totalScore = current;
      existing.totalDelta = current - baseline;
      await repo.save(existing);
    } catch (err) {
      this.logger.error(
        `snapshotHomeTotal failed for ${userId}: ${String(err)}`,
        'EvaluationService',
      );
    }
  }

  /**
   * Recompute a per-lesson summary off an event (avoids a circular dep between
   * RolePlayLivekitModule ↔ EvaluationModule — mirror of user.summary.recompute).
   * Fired when a RolePlay session completes through a backend choke-point
   * (resultLesson). Best-effort: swallow errors so the result screen never breaks.
   */
  @OnEvent('lesson.summary.recompute', { async: true })
  async handleLessonSummaryRecompute(payload: {
    userId?: string;
    lessonId?: number;
  }): Promise<void> {
    const userId = payload?.userId;
    const lessonId = payload?.lessonId;
    if (!userId || !lessonId) return;
    try {
      await this.refreshLessonSummary(userId, lessonId);
      // Mục 1 (2026-06-14): chốt snapshot tổng Home SAU khi lesson summary đã ghi
      // (ranh giới phiên) → delta "↑N/↓N" = tổng hiện tại − tổng phiên trước.
      await this.snapshotHomeTotal(userId);
      // Invalidate AFTER the row is written (not before, in resultLesson) so the
      // next Home read repopulates profileByUser/progressEvaluation from the
      // freshly-written roleplay summary instead of racing the async write.
      await this.cacheInvalidation.invalidateUserAggregates(userId).catch(() => undefined);
    } catch (err) {
      this.logger.error(
        `handleLessonSummaryRecompute failed for ${userId}/${lessonId}: ${String(err)}`,
        'EvaluationService',
      );
    }
  }

  private async updateLessonSummary(userId: string, lessonId: number) {
    const t0 = Date.now();
    const [learning, others] = await Promise.all([
      this.evalutionHistoryService.getLearningHistory(userId, lessonId),
      this.evalutionHistoryService.getOthersHistory(userId, lessonId),
    ]);
    const t1 = Date.now();

    const learningMap = pickLatestByKey(learning, (h) => h.stepType ?? undefined);
    const otherMap = pickLatestByKey(others, (h) => h.evaluationType ?? undefined);

    const vocab = learningMap.get(LearningStepTypeEnum.VOCABULARY);
    const grammar = learningMap.get(LearningStepTypeEnum.GRAMMAR);
    const blank = learningMap.get(LearningStepTypeEnum.BLANK);

    const roleplay = otherMap.get(EvaluationTypeEnum.ROLEPLAY);

    const learningMetrics = await this.computeLearningMetricsByHistory(userId, lessonId);
    const vocabAccuracy = learningMetrics.vocabAccuracy;
    const grammarScore = learningMetrics.grammarTab1Score;
    const learningScore =
      learningMetrics.totals.vocab || learningMetrics.totals.grammar || learningMetrics.totals.blank
        ? learningMetrics.tab1Score
        : null;

    // Mục 2 (2026-06-14): điểm PA per-lesson = TB CẢ BUỔI (mọi utterance), KHÔNG
    // chỉ lấy row mới nhất (pickLatestByKey) — câu cuối thường yếu nhất làm Home
    // pron/flu thấp hơn & lệch màn Kết quả (vốn đã TB cả buổi). `speak`/`roleplay`
    // (latest) vẫn giữ cho các đọc gpt_eval phía dưới.
    const speakPa = extractPaAvgFromRows(
      others.filter((h) => h.evaluationType === EvaluationTypeEnum.SPEAK),
    );
    const roleplayPa = extractPaAvgFromRows(
      others.filter((h) => h.evaluationType === EvaluationTypeEnum.ROLEPLAY),
    );

    const pronunciation = calculatePronunciationScore({
      LP_Tab2_Speak: { pron_score: speakPa.pron },
      Standalone_Speak: { pron_score: roleplayPa.pron },
      Standalone_RolePlay: { pa_avg: { pron_score: roleplayPa.pron } },
    });

    const fluency = calculateFluencyScore({
      LP_Tab2_Speak: { fluency_score: speakPa.fluency, prosody_score: speakPa.prosody },
      Standalone_Speak: { fluency_score: roleplayPa.fluency, prosody_score: roleplayPa.prosody },
      Standalone_RolePlay: { pa_avg: { fluency_score: roleplayPa.fluency } },
    });

    // 2026-06-03 fix (Home score=0): prefer the LiveKit roleplay agent's
    // persisted summaryFeedback for grammar/vocab/comm (the agent NEVER writes
    // evaluation_histories.gpt_eval, so the legacy path always yielded 0). For
    // the per-lesson summary we scope to the matching roleplay session.
    const rpHistoryForLesson = await this.dataSource
      .getRepository(HistoryRoleplayLivekit)
      .findOne({ where: { userId, roleplayId: lessonId }, order: { updatedAt: 'DESC' } });
    const rpFeedbackLesson = (rpHistoryForLesson?.summaryFeedback ?? null) as Record<
      string,
      unknown
    > | null;
    const summaryGrammarLesson = this.getFeedbackScore(rpFeedbackLesson, 'grammar_score');
    const summaryVocabLesson = this.getFeedbackScore(rpFeedbackLesson, 'vocab_score');
    const summaryCommLesson = this.getFeedbackScore(rpFeedbackLesson, 'comm_score');

    const vocabFromTab1 = calculateVocabularyScore({
      LP_Tab1: { vocab_accuracy: vocabAccuracy },
    });
    const vocabulary = vocabFromTab1 > 0 ? vocabFromTab1 : (summaryVocabLesson ?? 0);

    const gptGrammarFromEval =
      (
        (roleplay?.evaluationResult as Record<string, unknown>)?.gpt_eval as {
          grammar_score?: number;
        }
      )?.grammar_score ?? 0;
    const gptCommFromEval =
      (
        (roleplay?.evaluationResult as Record<string, unknown>)?.gpt_eval as {
          comm_score?: number;
        }
      )?.comm_score ?? 0;
    const roleplayGrammarScore = summaryGrammarLesson ?? gptGrammarFromEval;
    const roleplayCommScore = summaryCommLesson ?? gptCommFromEval;

    const grammarDimension = calculateGrammarScore({
      LP_Tab1: { grammar_tab1_score: grammarScore },
      LP_Tab3_Conversation: { gpt_eval: { grammar_score: roleplayGrammarScore } },
      Standalone_RolePlay: { gpt_eval: { grammar_score: roleplayGrammarScore } },
    });

    const gptEval = {
      vocabulary: (vocab?.evaluationResult as Record<string, unknown>)?.gpt_eval ?? null,
      grammar: (grammar?.evaluationResult as Record<string, unknown>)?.gpt_eval ?? null,
      blank: (blank?.evaluationResult as Record<string, unknown>)?.gpt_eval ?? null,
    };

    const communication = calculateCommunicationScore({
      LP_Tab3_Conversation: {
        gpt_eval: { comm_score: roleplayCommScore },
        pa_avg: { prosody_score: roleplayPa.prosody },
      },
      Standalone_RolePlay: {
        gpt_eval: { comm_score: roleplayCommScore },
        pa_avg: { prosody_score: roleplayPa.prosody },
      },
    });

    // D1: per-lesson overall also uses the PRD §6.5 5-dimension blend
    // (normalized over present dimensions). Dimensions here stay point-in-time —
    // EMA smoothing is scoped to the per-USER summary only. Was
    // calculateWeightedTabScore (learning/speak/roleplay pronunciation only).
    const overallScore = Math.round(
      calculateOverallFromDimensions({
        pronunciation,
        fluency,
        vocabulary,
        grammar: grammarDimension,
        communication,
      }),
    );

    const mappedLevel = mappingLevel(overallScore);

    const t2 = Date.now();
    const existing = await this.evalutionHistoryService.findOneSummeryByLesson(userId, lessonId);

    const previousScores = existing
      ? {
          learningScore: existing.learningScore ?? null,
          speakScore: existing.speakScore ?? null,
          roleplayScore: existing.roleplayScore ?? null,
          totalEvaluationScore: existing.totalEvaluationScore ?? null,
        }
      : null;

    const deltaScores = existing
      ? {
          learningScore:
            typeof existing.learningScore === 'number'
              ? learningScore - existing.learningScore
              : null,
          speakScore:
            typeof existing.speakScore === 'number' ? speakPa.pron - existing.speakScore : null,
          roleplayScore:
            typeof existing.roleplayScore === 'number'
              ? roleplayPa.pron - existing.roleplayScore
              : null,
          totalEvaluationScore:
            typeof existing.totalEvaluationScore === 'number'
              ? overallScore - existing.totalEvaluationScore
              : null,
        }
      : null;
    const t3 = Date.now();

    let summary: LessonEvaluationSummary;
    if (existing) {
      summary = Object.assign(existing, {
        learningScore,
        speakScore: speakPa.pron,
        roleplayScore: roleplayPa.pron,
        totalEvaluationScore: overallScore,
        mappedLevel,
        dimensions: {
          pronunciation,
          fluency,
          vocabulary,
          grammar: grammarDimension,
          communication,
          gpt_eval: gptEval,
          trend: {
            previous: previousScores,
            delta: deltaScores,
          },
        },
      });
    } else {
      summary = await this.evalutionHistoryService.createSummary(
        {
          userId,
          lessonId,
          learningScore,
          speakScore: speakPa.pron,
          roleplayScore: roleplayPa.pron,
          totalEvaluationScore: overallScore,
          mappedLevel,
        } as LessonEvaluationSummary,
        { pronunciation, fluency, vocabulary, grammarDimension, communication },
      );

      summary.dimensions = {
        ...(summary.dimensions ?? {}),
        gpt_eval: gptEval,
        trend: {
          previous: null,
          delta: null,
        },
      };
    }

    const t4 = Date.now();
    await this.evalutionHistoryService.saveSummary(summary as LessonEvaluationSummary);
    const t5 = Date.now();

    this.logger.log(`[LessonSummary] fetch_ms=${t1 - t0} find_ms=${t3 - t2} save_ms=${t5 - t4}`);
  }

  private async getLearningCompletionProgressByLevel(userId: string, level: Level) {
    const lessons = await this.dataSource.getRepository(LearningLesson).find({
      where: { level },
      select: ['id'],
    });

    const lessonIds = lessons.map((lesson) => lesson.id);
    if (lessonIds.length === 0) {
      return { totalLessons: 0, completedLessons: 0, percent: 0 };
    }

    const [learningDoneRows, speakDoneRows, roleplayDoneRows] = await Promise.all([
      this.dataSource
        .getRepository(UserProgressHistory)
        .createQueryBuilder('uph')
        .select('DISTINCT uph.lessonId', 'lessonId')
        .where('uph.userId = :userId', { userId })
        .andWhere('uph.lessonId IN (:...lessonIds)', { lessonIds })
        .andWhere('uph.completionStatus = :status', { status: true })
        .getRawMany<{ lessonId: number }>(),
      this.dataSource
        .getRepository(ProgressSpeak)
        .createQueryBuilder('ps')
        .innerJoin(Speak, 's', 's.id = ps.lessonId')
        .select('DISTINCT ps.lessonId', 'lessonId')
        .where('ps.userId = :userId', { userId })
        .andWhere('ps.lessonId IN (:...lessonIds)', { lessonIds })
        .andWhere('ps.completionStatus = :status', { status: true })
        .andWhere('s.typeLearning = :typeLearning', { typeLearning: TypeSpeak.LEARNING })
        .getRawMany<{ lessonId: number }>(),
      this.dataSource
        .getRepository(HistoryRoleplayLivekit)
        .createQueryBuilder('hr')
        .innerJoin(Roleplay, 'r', 'r.id = hr.roleplayId')
        .select('DISTINCT hr.roleplayId', 'lessonId')
        .where('hr.userId = :userId', { userId })
        .andWhere('hr.roleplayId IN (:...lessonIds)', { lessonIds })
        .andWhere('hr.completionStatus = :status', { status: true })
        .andWhere('r.typeLearning = :typeLearning', { typeLearning: TypeRoleplayLearning.LEARNING })
        .getRawMany<{ lessonId: number }>(),
    ]);

    const learningDoneSet = new Set(learningDoneRows.map((row) => Number(row.lessonId)));
    const speakDoneSet = new Set(speakDoneRows.map((row) => Number(row.lessonId)));
    const roleplayDoneSet = new Set(roleplayDoneRows.map((row) => Number(row.lessonId)));

    let completedLessons = 0;
    for (const lessonId of lessonIds) {
      if (
        learningDoneSet.has(lessonId) &&
        speakDoneSet.has(lessonId) &&
        roleplayDoneSet.has(lessonId)
      ) {
        completedLessons += 1;
      }
    }

    const percent = Math.round((completedLessons / lessonIds.length) * 100);
    return { totalLessons: lessonIds.length, completedLessons, percent };
  }

  private async updateOverallUserSummary(userId: string) {
    const [learning, others] = await Promise.all([
      this.evalutionHistoryService.getOverallSummary(userId),
      this.evalutionHistoryService.getOthersOverallSummary(userId),
    ]);

    const learningMap = pickLatestByKey(learning, (h) => h.stepType ?? undefined);
    const otherMap = pickLatestByKey(others, (h) => h.evaluationType ?? undefined);

    const vocab = learningMap.get(LearningStepTypeEnum.VOCABULARY);
    const grammar = learningMap.get(LearningStepTypeEnum.GRAMMAR);
    const blank = learningMap.get(LearningStepTypeEnum.BLANK);

    const speak = otherMap.get(EvaluationTypeEnum.SPEAK);
    const roleplay = otherMap.get(EvaluationTypeEnum.ROLEPLAY);
    // DEMO (post-Survey Demo Learning) is kept ONLY as a latest-source pointer
    // (latest_sources.demoHistoryId) for traceability — it is intentionally NOT
    // folded into any score dimension (2026-06-03 rule).
    const demo = otherMap.get(EvaluationTypeEnum.DEMO);

    // HOME: vocab/grammar = độ phủ toàn Level (user chốt 2026-06-10), KHÔNG dùng
    // độ-chính-xác-per-lesson như updateLessonSummary.
    const learningMetrics = await this.computeLearningMetricsByLevel(userId);
    const vocabAccuracy = learningMetrics.vocabAccuracy;
    const grammarScore = learningMetrics.grammarTab1Score;
    // ── D2: per-skill EMA (PRD §6.1, alpha=0.3) over the user's full history ──
    // Instead of the latest-utterance snapshot, each skill SOURCE is folded over
    // its session history. Standalone PA sources (SPEAK / ROLEPLAY) use
    // time-cluster sessions (gap > 30 min = new session); the LiveKit roleplay
    // holistic scores use one-row-per-session. Each session = ONE EMA step, so a
    // long burst neither dominates nor gets diluted. §6.2 cross-source weights
    // are preserved by feeding each EMA'd source through the same
    // calculate{Pronunciation,Fluency,Grammar,Communication}Score helpers.
    //
    // 2026-06-03 (rule): the post-Survey "Demo Learning" (EvaluationTypeEnum.DEMO)
    // is an onboarding placement try and MUST NOT count toward the score, so the
    // Standalone_Speak source (which DEMO used to feed) is intentionally dropped
    // from Pronunciation / Fluency here.
    const speakPronEMA = this.foldPaSourceEMA(others, EvaluationTypeEnum.SPEAK, 'pron');
    const speakFluencyEMA = this.foldPaSourceEMA(others, EvaluationTypeEnum.SPEAK, 'fluency');
    const speakProsodyEMA = this.foldPaSourceEMA(others, EvaluationTypeEnum.SPEAK, 'prosody');
    const roleplayPronEMA = this.foldPaSourceEMA(others, EvaluationTypeEnum.ROLEPLAY, 'pron');
    const roleplayFluencyEMA = this.foldPaSourceEMA(others, EvaluationTypeEnum.ROLEPLAY, 'fluency');
    const roleplayProsodyEMA = this.foldPaSourceEMA(others, EvaluationTypeEnum.ROLEPLAY, 'prosody');

    const pronunciation = calculatePronunciationScore({
      LP_Tab2_Speak: { pron_score: speakPronEMA },
      Standalone_RolePlay: { pa_avg: { pron_score: roleplayPronEMA } },
    });

    const fluency = calculateFluencyScore({
      LP_Tab2_Speak: { fluency_score: speakFluencyEMA, prosody_score: speakProsodyEMA },
      Standalone_RolePlay: { pa_avg: { fluency_score: roleplayFluencyEMA } },
    });

    // 2026-06-03 fix (Home score=0) + D2: grammar/vocab/comm come from the
    // LiveKit roleplay agent's per-session summaryFeedback (it NEVER writes
    // evaluation_histories.gpt_eval). Was: latest session only. Now: EMA-folded
    // across ALL of this user's roleplay sessions (one row = one true session).
    const rpHistoriesUser = await this.dataSource
      .getRepository(HistoryRoleplayLivekit)
      .find({ where: { userId }, order: { updatedAt: 'ASC' } });
    const roleplayGrammarScore = this.foldRoleplayFeedbackEMA(rpHistoriesUser, 'grammar_score');
    const roleplayVocabScore = this.foldRoleplayFeedbackEMA(rpHistoriesUser, 'vocab_score');
    const roleplayCommScore = this.foldRoleplayFeedbackEMA(rpHistoriesUser, 'comm_score');

    // Tab1 vocab accuracy is cumulative first-try mastery (an aggregate, not a
    // per-session signal) → keep the aggregate; fall back to the roleplay EMA
    // vocab signal only when the user has no Tab1 data yet.
    const vocabFromTab1User = calculateVocabularyScore({
      LP_Tab1: { vocab_accuracy: vocabAccuracy },
    });
    const vocabulary = vocabFromTab1User > 0 ? vocabFromTab1User : roleplayVocabScore;

    const grammarDimension = calculateGrammarScore({
      LP_Tab1: { grammar_tab1_score: grammarScore },
      LP_Tab3_Conversation: { gpt_eval: { grammar_score: roleplayGrammarScore } },
      Standalone_RolePlay: { gpt_eval: { grammar_score: roleplayGrammarScore } },
    });

    const gptEval = {
      vocabulary: (vocab?.evaluationResult as Record<string, unknown>)?.gpt_eval ?? null,
      grammar: (grammar?.evaluationResult as Record<string, unknown>)?.gpt_eval ?? null,
      blank: (blank?.evaluationResult as Record<string, unknown>)?.gpt_eval ?? null,
    };

    const communication = calculateCommunicationScore({
      LP_Tab3_Conversation: {
        gpt_eval: { comm_score: roleplayCommScore },
        pa_avg: { prosody_score: roleplayProsodyEMA },
      },
      Standalone_RolePlay: {
        gpt_eval: { comm_score: roleplayCommScore },
        pa_avg: { prosody_score: roleplayProsodyEMA },
      },
    });

    // ── D1: Overall = PRD §6.5 5-dimension blend ──────────────────────────
    // Pron×0.25 + Fluency×0.25 + Vocab×0.20 + Grammar×0.20 + Comm×0.10,
    // normalized over the dimensions that have data. Replaces the legacy
    // tab-weighted formula (calculateWeightedTabScore) which only blended
    // learning/speak/roleplay PRONUNCIATION and ignored grammar/vocab/comm.
    const overallScore = Math.round(
      calculateOverallFromDimensions({
        pronunciation,
        fluency,
        vocabulary,
        grammar: grammarDimension,
        communication,
      }),
    );

    const mappedLevel = mappingLevel(overallScore);

    const existing = await this.evalutionHistoryService.findOneUserSummary(userId);
    const summary = existing
      ? Object.assign(existing, {
          totalScore: overallScore,
          mappedLevel,
          dimensions: {
            pronunciation,
            fluency,
            vocabulary,
            grammar: grammarDimension,
            communication,
            gpt_eval: gptEval,
            trend: {
              previous: { totalScore: existing.totalScore ?? null },
              delta:
                typeof existing.totalScore === 'number'
                  ? { totalScore: overallScore - existing.totalScore }
                  : { totalScore: null },
            },
          },
          latestSources: {
            vocabHistoryId: vocab?.id ?? null,
            grammarHistoryId: grammar?.id ?? null,
            blankHistoryId: blank?.id ?? null,
            speakHistoryId: speak?.id ?? null,
            roleplayHistoryId: roleplay?.id ?? null,
            demoHistoryId: demo?.id ?? null,
          },
        })
      : await this.evalutionHistoryService.createUserSummary({
          userId,
          totalScore: overallScore,
          mappedLevel,
          dimensions: {
            pronunciation,
            fluency,
            vocabulary,
            grammar: grammarDimension,
            communication,
            gpt_eval: gptEval,
            trend: { previous: { totalScore: null }, delta: { totalScore: null } },
          },
          latestSources: {
            vocabHistoryId: vocab?.id ?? null,
            grammarHistoryId: grammar?.id ?? null,
            blankHistoryId: blank?.id ?? null,
            speakHistoryId: speak?.id ?? null,
            roleplayHistoryId: roleplay?.id ?? null,
            demoHistoryId: demo?.id ?? null,
          },
        });

    const saved = await this.evalutionHistoryService.saveUserSummary(summary);

    // 2026-06-12: ĐIỂM vừa recompute → PHẢI invalidate cache Home (`profileByUser`,
    // điểm Skill đọc qua findByUserId) + Tiến trình (`progressEvaluation`). TRƯỚC ĐÂY
    // chỉ invalidate khi ĐỔI LEVEL (updateProfileLevelIfNeeded) → học bài mới điểm
    // tăng trong DB nhưng Home đọc cache cũ → "điểm không đổi". Giờ invalidate MỖI
    // lần điểm đổi. (invalidateUserAggregates xoá cả profileByUser + progressEvaluation.)
    await this.cacheInvalidation.invalidateUserAggregates(userId).catch(() => undefined);

    const userRepo = this.dataSource.getRepository(User);
    const rewardUser = await userRepo.findOne({ where: { id: userId } });
    // 2026-06-24: Milestone "đạt điểm TỔNG >= 90" ĐÃ DỜI xuống SAU khi tính `perLevelTotal`
    // (điểm Home per-level THẬT). KHÔNG check `overallScore` GLOBAL nữa — global
    // calculateOverallFromDimensions mặc định LOẠI skill chưa học (normalize over present-dims) →
    // thổi phồng khi mới có vài skill cao → fire khi điểm Home (per-level, countZeroAsScore) còn <90
    // → user thấy <90 mà đã được coin. Xem block grant ngay sau `perLevelTotal` bên dưới.

    const existingProfile = await this.dataSource
      .getRepository(Profile)
      .findOne({ where: { userId } });
    const activeLearningLevel = (existingProfile?.currentLevel ??
      existingProfile?.level ??
      mappedLevel ??
      Level.A1) as Level;
    const learningProgress = await this.getLearningCompletionProgressByLevel(
      userId,
      activeLearningLevel,
    );
    // 2026-06-12: GATE auto qua level — dùng ĐÚNG điểm PER-LEVEL (getLevelScopedSnapshot,
    // qua getEvaluationSnapshot(userId, level)) = ĐÚNG cái App Home hiển thị (vocab/grammar
    // = ĐỘ PHỦ của level; pron/flu/comm = avg chất lượng per-level). KHÔNG dùng dims GLOBAL
    // (user_evaluation_summaries) nữa — nếu không "sàn kỹ năng" check sai nguồn (vd BachSky
    // global vocab=74 nhưng per-level coverage=0 vì chưa học bài A1 nào).
    //  (#1+#2) SÀN TỪNG KỸ NĂNG per-level: mọi skill >= ratio×levelMax → chưa học vocab →
    //          coverage 0 → bị chặn (không skip kỹ năng; skill mạnh không gánh skill yếu).
    //  (#4) bài mềm: %bài >= LEVEL_UP_LESSON_PERCENT (default 90).
    //  (#5) điểm sang band kế: mappingLevel(per-level total) > currentLevel (bỏ vùng-chết biên).
    //  (#3) +1 level/lần nằm trong updateProfileLevelIfNeeded.
    const LEVEL_UP_LESSON_PERCENT = Number(process.env.LEVEL_UP_LESSON_PERCENT ?? 90);
    const LEVEL_UP_MIN_SKILL_RATIO = Number(process.env.LEVEL_UP_MIN_SKILL_RATIO ?? 0.6);
    const levelSnapshot: any = await this.getEvaluationSnapshot(userId, activeLearningLevel);
    const perLevelSkills: Array<{ skill: string; score: number }> = Array.isArray(
      levelSnapshot?.averageSkillScores,
    )
      ? levelSnapshot.averageSkillScores
      : [];
    const perLevelTotal = Number(levelSnapshot?.totalScoreCurrent ?? 0);
    const perLevelMapped = mappingLevel(perLevelTotal);

    // 2026-06-24: Milestone "đạt điểm TỔNG >= 90 lần đầu" → +20 coin (one-time, cờ
    // isTotalScoreMilestoneRewarded). Trigger = `perLevelTotal` = điểm Home per-level THẬT
    // (getEvaluationSnapshot.totalScoreCurrent = ĐÚNG cái user thấy trên Home), KHÔNG overallScore
    // GLOBAL (thổi phồng khi mới vài skill → fire khi Home <90). ⚠️ source PRONUNCIATION_MILESTONE_80
    // (FE màn "nhận coin" poll đúng source này; amount 20). Bug 2026-06-11 (GIỮ): update ĐÚNG cột cờ
    // qua userRepo.update, KHÔNG save(rewardUser) (đè balance cũ đã load → xoá coin vừa cộng).
    if (rewardUser && !rewardUser.isTotalScoreMilestoneRewarded && perLevelTotal >= 90) {
      await this.coinService.applyBySource(
        userId,
        CoinTransactionSource.PRONUNCIATION_MILESTONE_80,
      );
      await userRepo.update({ id: userId }, { isTotalScoreMilestoneRewarded: true });
    }
    const minSkillFloor = this.getLevelMaxScore(activeLearningLevel) * LEVEL_UP_MIN_SKILL_RATIO;
    const skillsAtFloor =
      perLevelSkills.length >= 5 &&
      perLevelSkills.every((s) => Number(s?.score ?? 0) >= minSkillFloor);
    const scoreReachesNextBand = Number(perLevelMapped) > Number(activeLearningLevel);

    if (
      !scoreReachesNextBand ||
      learningProgress.percent < LEVEL_UP_LESSON_PERCENT ||
      !skillsAtFloor
    ) {
      return { summary: saved, levelChanged: false };
    }

    const levelUpdate = await this.profileLevelService.updateProfileLevelIfNeeded(
      userId,
      perLevelMapped,
    );

    if (!levelUpdate.levelChanged) {
      return { summary: saved, levelChanged: false };
    }

    const updatedActiveLearningLevel = levelUpdate.currentLevel ?? perLevelMapped;
    const updatedLearningProgress = await this.getLearningCompletionProgressByLevel(
      userId,
      updatedActiveLearningLevel,
    );

    if (updatedLearningProgress.percent < LEVEL_UP_LESSON_PERCENT) {
      return { summary: saved, levelChanged: true };
    }

    if (updatedActiveLearningLevel === Level.C2) {
      return { summary: saved, levelChanged: true };
    }

    const bumpedToNextLevel = await this.profileLevelService.updateProfileLevelIfNeeded(
      userId,
      (Number(updatedActiveLearningLevel) + 1) as Level,
    );

    return {
      summary: saved,
      levelChanged: levelUpdate.levelChanged || bumpedToNextLevel.levelChanged,
    };
  }
}
