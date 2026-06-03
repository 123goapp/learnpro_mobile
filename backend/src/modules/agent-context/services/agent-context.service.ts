import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';

import { LearningLesson } from '@modules/learning/entities/lesson.entity';
import { LessonBundle } from '@modules/lessons/entities/lesson-bundle.entity';
import { Roleplay } from '@modules/role-play-livekit/entities/roleplay.entity';
import { Profile } from '@modules/profile/entities/profile.entity';
import { User } from '@modules/user/entities/user.entity';
import { Character } from '@modules/character/entities/character.entity';
import { FreetalkHistory } from '@modules/freetalk/entities/freetalk-history.entity';
import {
  FreetalkHistoryType,
  FreetalkUserType,
} from '@modules/freetalk/const/freetalk.const';
import { ProgressFreetalk } from '@modules/freetalk/entities/progress-freetalk.entity';
import { FreetalkService } from '@modules/freetalk/services/freetalk.service';

import { LearningContentCurated } from '../entities/learning-content-curated.entity';
import { RoleplayCurated } from '../entities/roleplay-curated.entity';

/**
 * Service nội bộ phục vụ riêng cho LiveKit agent.
 * Trả về bundle: raw lesson data + curated content (nếu có) + user profile context.
 * KHÔNG dùng cho FE.
 */
@Injectable()
export class AgentContextService {
  constructor(
    @InjectRepository(LearningLesson)
    private readonly lessonRepo: Repository<LearningLesson>,
    @InjectRepository(LessonBundle)
    private readonly bundleRepo: Repository<LessonBundle>,
    @InjectRepository(Roleplay)
    private readonly roleplayRepo: Repository<Roleplay>,
    @InjectRepository(Profile)
    private readonly profileRepo: Repository<Profile>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
    @InjectRepository(FreetalkHistory)
    private readonly freetalkHistoryRepo: Repository<FreetalkHistory>,
    @InjectRepository(ProgressFreetalk)
    private readonly freetalkProgressRepo: Repository<ProgressFreetalk>,
    @InjectRepository(LearningContentCurated)
    private readonly learningCuratedRepo: Repository<LearningContentCurated>,
    @InjectRepository(RoleplayCurated)
    private readonly roleplayCuratedRepo: Repository<RoleplayCurated>,
    private readonly freetalkService: FreetalkService,
    private readonly dataSource: DataSource,
  ) {}

  async getLearningContext(lessonId: number, userId?: string) {
    const lesson = await this.lessonRepo.findOne({
      where: { id: lessonId },
      relations: ['contents', 'contents.words', 'contents.grammarPoints'],
    });

    if (!lesson) {
      throw new NotFoundException(`Lesson ${lessonId} not found`);
    }

    const curated = await this.learningCuratedRepo.findOne({
      where: { lessonId },
    });

    const profile = userId
      ? await this.profileRepo.findOne({ where: { userId } })
      : null;

    // ── Selected tutor (Character) ────────────────────────────────────
    // The Learning screen (Tab 1) greeting must use the tutor the user
    // SELECTED, not the hardcoded default "LINA". The selection is stored
    // on `users.selected_character_id`. We resolve it here (mirroring
    // `getFreetalkContext`) so the Python agent can interpolate the name
    // into its system prompt + kickoff greeting. ADD-only field: FE iOS
    // ignores unknown response keys, so this is FE-impact=0. When the user
    // has not selected a tutor, `tutor` is null and the agent falls back
    // to "LINA". Bug 2026-06-03 (tutor name ignored on Learning screen).
    let tutor: Character | null = null;
    if (userId) {
      const user = await this.userRepo.findOne({ where: { id: userId } });
      if (user?.selectedCharacterId) {
        tutor = await this.characterRepo.findOne({
          where: { id: user.selectedCharacterId },
        });
      }
    }

    return {
      lesson: {
        id: lesson.id,
        title: lesson.title,
        type: lesson.type,
        order: lesson.order,
        level: lesson.level,
        contents: (lesson.contents ?? []).map((c) => ({
          contentId: c.id,
          title: c.title,
          description: c.description,
          words: (c.words ?? []).map((w) => ({
            wordId: w.id,
            text: w.text,
            ipa: w.ipa,
            meaning: w.meaning,
            pronunciationAudioUrl: w.pronunciationAudioUrl,
          })),
          grammarPoints: (c.grammarPoints ?? []).map((g) => ({
            grammarPointId: g.id,
            grammarPoint: g.grammarPoint,
            example: g.example,
          })),
        })),
      },
      curated: curated
        ? {
            fillBlankQuestions: curated.fillBlankQuestions ?? [],
            warmupScript: curated.warmupScript ?? null,
            vocabTeachingNotes: curated.vocabTeachingNotes ?? {},
            grammarExamplesExtended: curated.grammarExamplesExtended ?? {},
          }
        : null,
      user: profile
        ? {
            userId: profile.userId,
            // TRANSLATION language (dịch nghĩa từ vựng).
            nativeLanguage: profile.nativeLanguage ?? 'vi',
            // Tutor SPEAKING/TEACHING language ("Ngôn ngữ của gia sư"). The
            // user sets this on the Learning settings sheet. DEFAULTS to
            // nativeLanguage when the user hasn't picked a tutor language yet
            // (per product rule: responseLanguage defaults to nativeLanguage).
            // Free-form string (FE picker offers ~50 languages).
            responseLanguage:
              profile.responseLanguage?.trim() ||
              profile.nativeLanguage?.trim() ||
              'vi',
            level: profile.level,
            currentLevel: profile.currentLevel,
          }
        : null,
      // Selected tutor (or null → agent defaults to "LINA"). Mirrors the
      // `tutor` shape returned by `getFreetalkContext`.
      tutor: tutor
        ? {
            id: tutor.id,
            name: tutor.name,
            personality: tutor.personality ?? [],
            speed: tutor.speed,
            countryCode: tutor.countryCode,
            gender: tutor.gender,
            introMessage: tutor.introMessage ?? '',
            voiceIntro: tutor.voiceIntro ?? '',
            responseLanguage: tutor.responseLanguage,
            responseMode: tutor.responseMode,
            responseLength: tutor.responseLength,
            feedbackStyle: tutor.feedbackStyle,
            avatar: tutor.avatar ?? '',
          }
        : null,
    };
  }

  async getRoleplayContext(roleplayId: number, userId?: string) {
    const roleplay = await this.roleplayRepo.findOne({
      where: { id: roleplayId },
      relations: ['tasks'],
    });

    if (!roleplay) {
      throw new NotFoundException(`Roleplay ${roleplayId} not found`);
    }

    const curated = await this.roleplayCuratedRepo.findOne({
      where: { roleplayId },
    });

    const profile = userId
      ? await this.profileRepo.findOne({ where: { userId } })
      : null;

    // For LEARNING-typed roleplay (Tab 3 in LearnPath), also resolve parent lesson context.
    let parentLessonContext: Awaited<ReturnType<typeof this.getLearningContext>> | null = null;
    if (roleplay.typeLearning === 'LEARNING') {
      const bundle = await this.bundleRepo.findOne({
        where: { roleplayId },
      });
      if (bundle && bundle.learningLessonId) {
        parentLessonContext = await this.getLearningContext(
          bundle.learningLessonId,
          userId,
        );
      }
    }

    return {
      roleplay: {
        id: roleplay.id,
        name: roleplay.name,
        scenario: roleplay.scenario,
        description: roleplay.description,
        subTheme: roleplay.subTheme,
        keyVocabularies: roleplay.keyVocabularies ?? [],
        levelId: roleplay.levelId,
        scenarioTag: roleplay.scenarioTag,
        openingLine: roleplay.openingLine,
        typeLearning: roleplay.typeLearning,
        roleLearner: roleplay.roleLearner,
        roleAI: roleplay.roleAI,
        categoryId: roleplay.categoryId,
        isCustom: roleplay.isCustom,
        tasks: (roleplay.tasks ?? [])
          .sort((a, b) => a.taskOrder - b.taskOrder)
          .map((t) => ({
            id: t.id,
            taskOrder: t.taskOrder,
            title: t.title,
            content: t.content,
            example: t.example,
          })),
      },
      curated: curated
        ? {
            taskHints: curated.taskHints ?? {},
            openingVariants: curated.openingVariants ?? [],
            successCriteria: curated.successCriteria ?? {},
          }
        : null,
      parentLesson: parentLessonContext,
      user: profile
        ? {
            userId: profile.userId,
            nativeLanguage: profile.nativeLanguage ?? 'vi',
            level: profile.level,
            currentLevel: profile.currentLevel,
          }
        : null,
    };
  }

  /**
   * Freetalk agent context.
   *
   * Returns everything the Python Freetalk agent needs to build the
   * system prompt and the kickoff greeting for one conversation:
   *
   *   - `conversation`: id, type (freetalk / translate), lifecycle
   *      timestamps, plus the LATEST cached summary of past dialogue
   *      and a computed `timeAwayMs` so the agent can pick a natural
   *      welcome-back line ("just now" / "5 minutes ago" / "2 days ago").
   *   - `recentMessages`: last N user+ai turns ordered by sequence
   *      asc — the agent uses these to remember the immediate prior
   *      context (separate from the long-form summary).
   *   - `user`: id + name + native language + CEFR level (from
   *      Profile.currentLevel, fallback to Profile.level).
   *   - `tutor` (Character row resolved via `User.selectedCharacterId`):
   *      name + personality[] + speed + country + gender + voiceIntro
   *      + introMessage + responseLanguage / responseMode /
   *      responseLength / feedbackStyle. The agent renders ONE prompt
   *      template with these fields injected so we can scale to 20+
   *      tutors without 20 prompt files.
   *
   * Auth: this method is reached only via the
   * `@Controller('internal/agent-context')` route protected by
   * `InternalAgentGuard` (header `X-Internal-Key` must match
   * `INTERNAL_AGENT_KEY` env).
   */
  async getFreetalkContext(conversationId: number, userId?: string) {
    // 1. Conversation row — userId scoping is enforced if provided so
    // the agent worker can't accidentally pull another user's session.
    const conversation = await this.freetalkHistoryRepo.findOne({
      where: userId ? { id: conversationId, userId } : { id: conversationId },
    });
    if (!conversation) {
      throw new NotFoundException(
        `Freetalk conversation ${conversationId} not found`,
      );
    }

    const resolvedUserId = conversation.userId;

    // 2. User + Profile + Character — parallel.
    const [user, profile] = await Promise.all([
      this.userRepo.findOne({ where: { id: resolvedUserId } }),
      this.profileRepo.findOne({ where: { userId: resolvedUserId } }),
    ]);

    let character: Character | null = null;
    if (user?.selectedCharacterId) {
      character = await this.characterRepo.findOne({
        where: { id: user.selectedCharacterId },
      });
    }

    // 3. Recent message history — last N turns asc-sorted so the
    // agent can hand them to the LLM as the recent chat context.
    const RECENT_LIMIT = 20;
    const recentRowsDesc = await this.freetalkProgressRepo
      .createQueryBuilder('p')
      .where('p.historyId = :id', { id: conversationId })
      .orderBy('p.sequence', 'DESC')
      .limit(RECENT_LIMIT)
      .getMany();
    const recentMessages = recentRowsDesc
      .slice()
      .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))
      .map((p) => ({
        sequence: p.sequence,
        userType: p.userType,
        text: p.text ?? '',
        createdAt: p.createdAt,
      }));

    // 4. Latest summary — uses FreetalkService's cached summarizer.
    // Empty string when the conversation has < 2 paired turns (cold
    // start) — agent treats this as "first-time intro".
    let lastSummary = '';
    try {
      const sumResp = await this.freetalkService.summarizeLatest(conversationId);
      lastSummary = (sumResp?.data?.summary ?? '').trim();
    } catch {
      lastSummary = '';
    }

    // 5. Time-away — pick the most recent activity timestamp. iOS
    // calls PATCH /exit-time when user leaves the screen, so
    // `exitedAt` is more authoritative than `lastMessageAt` when set.
    const lastActivityAt =
      conversation.exitedAt ??
      conversation.lastMessageAt ??
      conversation.startedAt ??
      null;
    const timeAwayMs = lastActivityAt
      ? Math.max(0, Date.now() - new Date(lastActivityAt).getTime())
      : null;

    // 6. Resolve learner name + CEFR. Profile.name is the onboarding
    // "display name" iOS asks at step 1.6.
    const learnerName = profile?.name?.trim() || user?.name?.trim() || '';
    const cefrLevel = profile?.currentLevel ?? profile?.level ?? null;

    return {
      conversation: {
        id: conversation.id,
        type: conversation.type ?? FreetalkHistoryType.FREETALK,
        name: conversation.name ?? null,
        timezone: conversation.timezone ?? null,
        startedAt: conversation.startedAt,
        lastMessageAt: conversation.lastMessageAt,
        exitedAt: conversation.exitedAt,
        lastSummary,
        timeAwayMs,
        isFirstSession: recentMessages.length === 0,
      },
      recentMessages,
      user: {
        userId: resolvedUserId,
        name: learnerName,
        nativeLanguage:
          profile?.nativeLanguage?.trim() ||
          user?.nativeLanguage?.trim() ||
          'vi',
        cefr: cefrLevel,
      },
      tutor: character
        ? {
            id: character.id,
            name: character.name,
            // PRD §6.1 — "Giải thích personality từng tutor". We
            // pass the array verbatim; the agent prompt joins with
            // commas and feeds it as the persona descriptor.
            personality: character.personality ?? [],
            speed: character.speed,
            countryCode: character.countryCode,
            gender: character.gender,
            introMessage: character.introMessage ?? '',
            voiceIntro: character.voiceIntro ?? '',
            responseLanguage: character.responseLanguage,
            responseMode: character.responseMode,
            responseLength: character.responseLength,
            feedbackStyle: character.feedbackStyle,
            avatar: character.avatar ?? '',
          }
        : null,
      // Constant we pin to the response so the agent doesn't need to
      // hardcode it on its side — keeps the contract one-way.
      userTypeEnum: {
        user: FreetalkUserType.USER,
        ai: FreetalkUserType.AI,
      },
    };
  }
}
