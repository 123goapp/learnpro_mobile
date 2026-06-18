import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';

import { Level, LevelName } from '../../../common/enums/level.enum';

import { LearningLesson } from '@modules/learning/entities/lesson.entity';
import { LessonBundle } from '@modules/lessons/entities/lesson-bundle.entity';
import { Roleplay } from '@modules/role-play-livekit/entities/roleplay.entity';
import { Profile } from '@modules/profile/entities/profile.entity';
import { User } from '@modules/user/entities/user.entity';
import { Character } from '@modules/character/entities/character.entity';
import { CharacterUnlockType } from '../../../common/enums/character-unlock-type.enum';
import { PaymentStatus } from '../../../common/enums/payment-status.enum';
import { Gender } from '../../../common/enums/gender.enum';
import { getLocalMoment } from '../../../common/utils/timezone.util';
import { FreetalkHistory } from '@modules/freetalk/entities/freetalk-history.entity';
import {
  FreetalkHistoryType,
  FreetalkUserType,
} from '@modules/freetalk/const/freetalk.const';
import { ProgressFreetalk } from '@modules/freetalk/entities/progress-freetalk.entity';
import { FreetalkService } from '@modules/freetalk/services/freetalk.service';

import { Survey } from '@modules/survey/entities/survey.entity';

import { LearningContentCurated } from '../entities/learning-content-curated.entity';
import { RoleplayCurated } from '../entities/roleplay-curated.entity';
import { DemoLesson } from '../entities/demo-lesson.entity';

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
    @InjectRepository(Survey)
    private readonly surveyRepo: Repository<Survey>,
    @InjectRepository(DemoLesson)
    private readonly demoLessonRepo: Repository<DemoLesson>,
    private readonly freetalkService: FreetalkService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Quyết định TTS cho LearnPath / FreeTalk / DemoLearning:
   *  - ElevenLabs (voice = code) NẾU tutor có mã ElevenLabs thật (khác 'OpenAI_TTS')
   *    VÀ user được phép premium: PAID, hoặc đang trong phiên trial
   *    (premiumTrialActive), hoặc tutor là COIN (đã sở hữu mới chọn được).
   *  - Ngược lại → OpenAI (voice=null → agent dùng OPENAI_TTS_VOICE mặc định).
   * RolePlay / LiveTranslate KHÔNG dùng helper này (giữ OpenAI).
   */
  private resolveTutorTts(
    user: User | null,
    tutor: Character | null,
  ): {
    provider: 'elevenlabs' | 'openai';
    voice: string | null;
    openaiVoice: string;
  } {
    // Giọng OpenAI "tương ứng" tutor (gpt-4o-mini-tts, theo giới tính, ổn định
    // per-tutor) — LUÔN trả về để agent dùng làm: (a) giọng khi không premium,
    // (b) GIỌNG FALLBACK khi ElevenLabs lỗi/HẾT QUOTA lúc synth (FallbackAdapter).
    const openaiVoice = this.resolveTutorOpenAiVoice(tutor);
    const code = tutor?.codeElevenlabVoice ?? null;
    const hasEleven = !!code && code !== 'OpenAI_TTS';
    if (!hasEleven) return { provider: 'openai', voice: null, openaiVoice };

    // Trial premium = đang trong cửa sổ trial (active) VÀ chưa tiêu hết 20' (used=false).
    // Việc "tiêu" trial (set used=true khi đủ 20' học) làm ở user.service.updateTime,
    // KHÔNG làm ở đây → premium duy trì qua mọi phiên AI trong 20' đầu.
    const trialPremium =
      user?.premiumTrialActive === true && user?.premiumTrialUsed !== true;
    const allowed =
      user?.paymentStatus === PaymentStatus.PAID ||
      trialPremium ||
      tutor?.unlockType === CharacterUnlockType.COIN;
    if (!allowed) return { provider: 'openai', voice: null, openaiVoice };
    return { provider: 'elevenlabs', voice: code, openaiVoice };
  }

  /**
   * Giọng OpenAI gpt-4o-mini-tts "tương ứng" tutor. Dùng cho nhánh OpenAI thuần
   * LẪN fallback khi ElevenLabs hết quota/lỗi. Thứ tự:
   *  1) GIỌNG PIN SẴN per-tutor ở cột `characters.openai_voice` (ưu tiên — chủ
   *     động chọn giọng hợp persona; chạy 1 lần/phiên, không tải server).
   *  2) Fallback suy theo GIỚI TÍNH + hash tên (tutor chưa set / giá trị lạ) →
   *     mỗi tutor vẫn ra 1 giọng nhất quán, hợp giới tính.
   * (Giọng hợp lệ gpt-4o-mini-tts — KHÔNG gồm cedar/marin chỉ có ở realtime.)
   */
  private resolveTutorOpenAiVoice(tutor: Character | null): string {
    const VALID = new Set([
      'alloy', 'ash', 'ballad', 'coral', 'echo', 'fable',
      'nova', 'onyx', 'sage', 'shimmer', 'verse',
    ]);
    const pinned = (tutor?.openaiVoice ?? '').trim().toLowerCase();
    if (VALID.has(pinned)) return pinned;
    const FEMALE = ['nova', 'shimmer', 'coral', 'sage', 'fable'];
    const MALE = ['onyx', 'echo', 'ash', 'ballad', 'verse'];
    const list = tutor?.gender === Gender.MALE ? MALE : FEMALE;
    const key = String(tutor?.name ?? tutor?.id ?? '');
    let h = 0;
    for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
    return list[h % list.length] ?? 'nova';
  }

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
    let tutorUser: User | null = null;
    if (userId) {
      tutorUser = await this.userRepo.findOne({ where: { id: userId } });
      if (tutorUser?.selectedCharacterId) {
        tutor = await this.characterRepo.findOne({
          where: { id: tutorUser.selectedCharacterId },
        });
      }
    }

    return {
      // TTS theo tutor + quyền premium (LearnPath/FreeTalk/Demo dùng ElevenLabs
      // khi tutor có voice ElevenLabs & user đang được phép premium; ngược lại OpenAI).
      tts: this.resolveTutorTts(tutorUser, tutor),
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

    // TTS voice (Bug 2026-06-17): Custom RolePlay (My RolePlay) carries the
    // Character the user chose at creation (`roleplay.characterId`). Resolve THAT
    // character's voice so the AI sounds like the chosen tutor — previously the
    // agent only saw `roleplay.openaiVoice` (NULL for custom) → every custom
    // roleplay used the single default voice (cfg.openai_tts_voice). Curriculum
    // roleplays keep their per-scenario pinned `openaiVoice`. The eleven-code is
    // returned too (future ElevenLabs path); the agent currently uses
    // `tts.openaiVoice`. resolveTutorTts handles a null user/character safely.
    let tts: { provider: 'elevenlabs' | 'openai'; voice: string | null; openaiVoice: string };
    if (roleplay.isCustom && roleplay.characterId) {
      const [character, user] = await Promise.all([
        this.characterRepo.findOne({ where: { id: roleplay.characterId } }),
        userId ? this.userRepo.findOne({ where: { id: userId } }) : Promise.resolve(null),
      ]);
      tts = this.resolveTutorTts(user, character);
    } else {
      // Curriculum roleplay: keep its per-scenario pinned OpenAI voice (agent
      // whitelists + falls back to its default if absent/invalid → unchanged).
      tts = { provider: 'openai', voice: null, openaiVoice: roleplay.openaiVoice ?? '' };
    }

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
        // Giọng OpenAI TTS riêng cho scenario tab RolePlay (NULL ⇒ agent dùng
        // giọng mặc định cfg.openai_tts_voice). Chỉ ROLEPLAY mới có data.
        openaiVoice: roleplay.openaiVoice ?? null,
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
      // Resolved TTS voice (custom → chosen Character's voice; curriculum →
      // scenario voice). Agent reads `tts.openaiVoice`. 2026-06-17.
      tts,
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

    // 2. User + Profile + Survey — parallel. Survey is best-effort (null when
    // the learner skipped onboarding) so it never blocks the session context.
    const [user, profile, survey] = await Promise.all([
      this.userRepo.findOne({ where: { id: resolvedUserId } }),
      this.profileRepo.findOne({ where: { userId: resolvedUserId } }),
      this.surveyRepo
        .findOne({ where: { userId: resolvedUserId } })
        .catch(() => null),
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

    // 7. Survey profile — the learner's onboarding answers so the agent can
    // tailor topics: goal (achievement[0]), interests (hobbies), gender, age.
    // Used SUBTLY (steer topic/tone), never read back verbatim.
    const surveyProfile = {
      goal: survey?.achievement?.[0]?.trim() || null,
      goals: Array.isArray(survey?.achievement) ? survey!.achievement : [],
      hobbies: Array.isArray(survey?.hobbies) ? survey!.hobbies : [],
      gender: profile?.gender ?? null,
      age: profile?.age ?? null,
      dailyTimeGoal: survey?.timePractice ?? null,
    };

    // 8. GLOBAL last-talk — most-recent activity across ALL the learner's
    // FREETALK conversations (any topic), EXCLUDING the current one, so the
    // agent can say "last time we talked, N ago" (req: not just same topic).
    let globalLastTalkAt: Date | null = null;
    try {
      const convs = await this.freetalkHistoryRepo.find({
        where: { userId: resolvedUserId, type: FreetalkHistoryType.FREETALK },
        select: ['id', 'startedAt', 'lastMessageAt', 'exitedAt'],
      });
      for (const c of convs) {
        if (c.id === conversationId) continue; // skip the session just opened
        const t = c.lastMessageAt ?? c.exitedAt ?? c.startedAt ?? null;
        if (t) {
          const d = new Date(t);
          if (!globalLastTalkAt || d > globalLastTalkAt) globalLastTalkAt = d;
        }
      }
    } catch {
      globalLastTalkAt = null;
    }
    const globalTimeAwayMs = globalLastTalkAt
      ? Math.max(0, Date.now() - globalLastTalkAt.getTime())
      : null;

    // 9. Current LOCAL time of the learner (from users.time_zone, fallback the
    // conversation's stored tz) — so the agent greets with the right part of
    // day instead of guessing / using server time.
    let userLocalTime: string | null = null;
    let userLocalHour: number | null = null;
    try {
      const m = getLocalMoment(
        new Date(),
        user?.timeZone ?? conversation.timezone ?? null,
      );
      userLocalTime = m.format('YYYY-MM-DD HH:mm');
      userLocalHour = m.hour();
    } catch {
      userLocalTime = null;
      userLocalHour = null;
    }
    const partOfDay =
      userLocalHour == null
        ? null
        : userLocalHour < 12
          ? 'morning'
          : userLocalHour < 18
            ? 'afternoon'
            : 'evening';

    // 10. Learning status (kept LIGHT — just enough to suggest topics). My
    // RolePlay (custom scenarios the learner created) is the PRIMARY source of
    // fresh topic ideas; recent roleplays/lessons add light continuity hooks.
    // Every query is best-effort → empty on any error (never break context).
    let customRoleplays: Array<{ id: number; title: string; scenario: string }> = [];
    try {
      const rows = await this.roleplayRepo.find({
        where: { userId: resolvedUserId, isCustom: true },
        order: { id: 'DESC' },
        take: 5,
      });
      customRoleplays = rows.map((r) => ({
        id: r.id,
        title: (r.nameShort?.trim() || r.name || '').trim(),
        scenario: (r.scenario ?? '').slice(0, 200),
      }));
    } catch {
      customRoleplays = [];
    }

    let recentRoleplays: Array<{ title: string }> = [];
    try {
      const rows: Array<{ title: string }> = await this.dataSource.query(
        `SELECT COALESCE(NULLIF(r."nameShort", ''), r.name) AS title
           FROM history_roleplay_livekit h
           JOIN roleplay r ON r.id = h."roleplayId"
          WHERE h."userId" = $1 AND h."completionStatus" = true
          ORDER BY h."updatedAt" DESC NULLS LAST
          LIMIT 3`,
        [resolvedUserId],
      );
      recentRoleplays = (rows || []).filter((x) => x.title);
    } catch {
      recentRoleplays = [];
    }

    let recentLessons: Array<{ title: string }> = [];
    try {
      const rows: Array<{ title: string }> = await this.dataSource.query(
        `SELECT ll.title AS title
           FROM user_progress_history h
           JOIN learning_lesson ll ON ll.id = h."lessonId"
          WHERE h."userId" = $1
          ORDER BY h."updatedAt" DESC NULLS LAST
          LIMIT 3`,
        [resolvedUserId],
      );
      recentLessons = (rows || []).filter((x) => x.title);
    } catch {
      recentLessons = [];
    }

    const learningStatus = {
      cefr: this.mapLevelToCefr(cefrLevel as Level | null),
      customRoleplays, // My RolePlay — primary topic-suggestion source
      recentRoleplays,
      recentLessons,
    };

    return {
      // TTS theo tutor + quyền premium (FreeTalk dùng ElevenLabs khi đủ điều kiện).
      tts: this.resolveTutorTts(user, character),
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
        // Time since the learner last talked in ANY topic (not just this one).
        globalLastTalkAt,
        globalTimeAwayMs,
        isFirstSession: recentMessages.length === 0,
      },
      recentMessages,
      user: {
        userId: resolvedUserId,
        name: learnerName,
        // Onboarding survey + profile facts (used SUBTLY to tailor topics/tone).
        profile: surveyProfile,
        // Learner's current local time so the agent greets with the right
        // part-of-day (morning/afternoon/evening) — see users.time_zone.
        localTime: userLocalTime,
        localHour: userLocalHour,
        partOfDay,
        // TRANSLATION language (dịch nghĩa từ vựng tiếng Anh).
        nativeLanguage:
          profile?.nativeLanguage?.trim() ||
          user?.nativeLanguage?.trim() ||
          'vi',
        // Tutor SPEAKING/TEACHING language ("Ngôn ngữ của gia sư"). The user
        // sets this on the settings sheet (profile.responseLanguage). DEFAULTS
        // to nativeLanguage when unset (per product rule: responseLanguage
        // defaults to nativeLanguage). Mirrors getLearningContext so Freetalk
        // honours the tutor language too. NOTE: distinct from the `tutor`
        // (Character) block's responseLanguage, which is the catalog enum.
        responseLanguage:
          profile?.responseLanguage?.trim() ||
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
      // Learning status — light, topic-suggestion oriented. My RolePlay
      // (customRoleplays) is the primary source of fresh topic ideas.
      learningStatus,
      // Constant we pin to the response so the agent doesn't need to
      // hardcode it on its side — keeps the contract one-way.
      userTypeEnum: {
        user: FreetalkUserType.USER,
        ai: FreetalkUserType.AI,
      },
    };
  }

  // ── Demo Learning ("Học thử") ──────────────────────────────────────────
  //
  // FE values for `surveys.achievement[]` (the goal the learner picked at
  // onboarding) → the `goal` label used by the `demo_lessons` grid. The
  // Excel content (25 rows = 5 CEFR × 5 goals) keys on these five labels.
  // Decision 2026-06-03: NO silent guessing. If we can't map a goal or find
  // a matching (level, goal) row we throw a clear error (data-safe) instead
  // of teaching the wrong material.
  private static readonly GOAL_LABEL_BY_ACHIEVEMENT: Readonly<
    Record<string, string>
  > = {
    'Career & Work': 'Workplace Communication',
    'Travel & Living Abroad': 'Travel',
    'Exams & Academic': 'Academic',
    'Confidence & Fluency': 'Self-Development',
    'Daily Conversation': 'General / Other',
  };

  /** Map a numeric `profiles.level` (Level enum 1..6) to its CEFR code. */
  private mapLevelToCefr(level?: Level | null): string | null {
    switch (level) {
      case Level.A1:
        return LevelName.A1;
      case Level.A2:
        return LevelName.A2;
      case Level.B1:
        return LevelName.B1;
      case Level.B2:
        return LevelName.B2;
      case Level.C1:
        return LevelName.C1;
      case Level.C2:
        return LevelName.C2;
      default:
        return null;
    }
  }

  /**
   * Map the learner's first survey achievement to a demo `goal` label.
   * Returns null when the achievement isn't one of the five known values.
   */
  private mapAchievementToGoal(achievement?: string | null): string | null {
    if (!achievement) return null;
    const key = achievement.trim();
    return AgentContextService.GOAL_LABEL_BY_ACHIEVEMENT[key] ?? null;
  }

  /**
   * Demo Learning agent context.
   *
   * Resolves the single trial lesson for a user from their Survey choices:
   *   - CEFR level  ← `profiles.currentLevel ?? profiles.level` (numeric → CEFR)
   *   - goal        ← `surveys.achievement[0]` mapped to a demo goal label
   * then looks up the matching `demo_lessons` row (unique on level+goal).
   *
   * Unlike `getLearningContext` there is NO lessonId — the worker dispatches
   * `demo-agent` with only `{userId, level, native_language}` in metadata, so
   * we resolve everything from `userId` here. The token endpoint hardcodes
   * `lessonId: 0`; the demo never touches the `learning_lesson` table.
   *
   * Throws (data-safe, per the "Hỏi/Báo lỗi" decision) when:
   *   - the user has no profile / no survey,
   *   - the level can't be mapped to a CEFR code,
   *   - the achievement can't be mapped to a known goal, or
   *   - no `demo_lessons` row exists for that (level, goal).
   *
   * Auth: reached only via `@Controller('internal/agent-context')` behind
   * `InternalAgentGuard` (header `X-Internal-Key`). FE iOS never calls it.
   */
  async getDemoContext(userId: string) {
    if (!userId || !userId.trim()) {
      throw new BadRequestException('userId is required for demo context');
    }

    const [profile, survey] = await Promise.all([
      this.profileRepo.findOne({ where: { userId } }),
      this.surveyRepo.findOne({ where: { userId } }),
    ]);

    if (!profile) {
      throw new NotFoundException(`Profile for user ${userId} not found`);
    }
    if (!survey) {
      throw new NotFoundException(
        `Survey for user ${userId} not found — cannot resolve demo goal`,
      );
    }

    const cefrLevel = this.mapLevelToCefr(
      profile.currentLevel ?? profile.level,
    );
    if (!cefrLevel) {
      throw new BadRequestException(
        `Cannot map level "${profile.currentLevel ?? profile.level}" to a CEFR code for demo`,
      );
    }

    const firstAchievement = Array.isArray(survey.achievement)
      ? survey.achievement[0]
      : null;
    const goal = this.mapAchievementToGoal(firstAchievement);
    if (!goal) {
      throw new BadRequestException(
        `Cannot map survey achievement "${firstAchievement ?? ''}" to a demo goal`,
      );
    }

    const demo = await this.demoLessonRepo.findOne({
      where: { cefrLevel, goal },
    });
    if (!demo) {
      throw new NotFoundException(
        `No demo lesson found for level "${cefrLevel}" + goal "${goal}"`,
      );
    }

    // Resolve the SELECTED tutor (Character) so the demo greeting uses the
    // user's chosen persona, mirroring getLearningContext. Falls back to null
    // → agent defaults to "Nova" (the DemoLearn prompt default tutor).
    let tutor: Character | null = null;
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (user?.selectedCharacterId) {
      tutor = await this.characterRepo.findOne({
        where: { id: user.selectedCharacterId },
      });
    }

    return {
      // TTS theo tutor + quyền premium (DemoLearning dùng ElevenLabs khi đủ điều kiện).
      tts: this.resolveTutorTts(user, tutor),
      demo: {
        id: demo.id,
        cefrLevel: demo.cefrLevel,
        goal: demo.goal,
        topic: demo.topic ?? null,
        title: demo.title ?? null,
        // The English sentence the learner practises ({{phrase}}).
        phrase: demo.phrase,
        meaning: demo.meaning ?? null,
        situation: demo.situation ?? null,
        keywords: demo.keywords ?? null,
        grammar: demo.grammar ?? null,
        // {{expansion}} — a related variation suggested in Step 5.
        expansion: demo.expansion ?? null,
        hook: demo.hook ?? null,
      },
      user: {
        userId: profile.userId,
        name: profile.name?.trim() || user?.name?.trim() || '',
        // TRANSLATION language (dịch nghĩa từ vựng tiếng Anh).
        nativeLanguage: profile.nativeLanguage ?? 'vi',
        // Tutor SPEAKING/TEACHING language; defaults to nativeLanguage.
        responseLanguage:
          profile.responseLanguage?.trim() ||
          profile.nativeLanguage?.trim() ||
          'vi',
        // The resolved CEFR code the demo grid used ({{level}}).
        level: cefrLevel,
        goal,
      },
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
}
