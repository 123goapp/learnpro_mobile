import { Learning } from '@modules/learning/entities/learning.entity';
import { LearningLesson } from '@modules/learning/entities/lesson.entity';
import { Step, StepType } from '@modules/step/entities/step.entity';
import { LessonContent } from '@modules/step/interface/instruction.interface';
import { Injectable } from '@nestjs/common';
import { isEnglishOnly } from '@share/helpers/instruction.helper';
import { Level } from '../enums/level.enum';
import { CacheKeyRegistry } from './cache-key.registry';
import { CacheService } from './cache.service';

@Injectable()
export class CachePromptLearnPathService {
  private readonly CACHE_TTL = {
    STRUCTURE: 2592000,
  };

  constructor(private readonly redisService: CacheService) {}

  async extractLessonContent(blocks: LearningLesson[], lessonId: number): Promise<LessonContent> {
    const cacheKey = CacheKeyRegistry.extractLessonContent(lessonId);
    return this.redisService.getOrSet(cacheKey, async () => {
      const allVocabulary = new Set<string>();
      const allGrammar = new Set<string>();
      const allBlanks = new Set<string>();
      for (const block of blocks) {
        for (const step of block.steps ?? []) {
          switch (step.type) {
            case 'vocabulary':
              if (step.word_or_structure) allVocabulary.add(step.word_or_structure);
              break;
            case 'grammar':
              if (step.word_or_structure) allGrammar.add(step.word_or_structure);
              break;
            case 'blank':
              if (step.word_or_structure) allBlanks.add(step.word_or_structure);
              break;
          }
        }
      }

      return {
        allVocabulary: Array.from(allVocabulary),
        allGrammar: Array.from(allGrammar),
        allBlanks: Array.from(allBlanks),
      };
    });
  }

  async filteredStepsLessonContent(
    allSteps: { block: Learning; step: Step }[],
    lessonId: number,
  ): Promise<any> {
    const cacheKey = CacheKeyRegistry.filteredStepsLessonContent(lessonId);
    return this.redisService.getOrSet(cacheKey, async () => {
      const vocabState = new Map<string, boolean>();
      const grammarState = new Map<string, boolean>();

      const result: { block: Learning; step: Step }[] = [];

      // Inject greeting block + 2 step (false → true) vào đầu
      const greetingBlock: Learning = {
        id: 1,
        title: 'Greeting',
        type: 0,
        order: 0,
        contextConversation: null,
        studentRole: null,
        teacherRole: null,
        lessonId,
        steps: [],
      } as unknown as Learning;

      const greetingStepBase: Step = {
        id: 2,
        title: 'Greeting',
        type: StepType.GREETING,
        order: 0,
        language: 'en',
        example: '',
        word_or_structure: '',
        maxAttempts: 3,
        audio_name: null,
        audio_link: null,
        blockId: -1,
        contents: [],
      } as unknown as Step;

      result.push({ block: greetingBlock, step: { ...greetingStepBase, userAction: false } });
      result.push({ block: greetingBlock, step: { ...greetingStepBase, userAction: true } });

      for (const { block, step } of allSteps) {
        // Skip nếu DB vô tình có greeting
        if (step.type === StepType.GREETING) continue;

        /** VOCABULARY */
        if (step.type === StepType.VOCABULARY) {
          const key = step.word_or_structure;
          if (vocabState.has(key)) continue;
          vocabState.set(key, true);

          result.push({ block, step: { ...step, id: step.id + 1, userAction: false } });
          result.push({ block, step: { ...step, id: step.id + 2, userAction: false } });
          result.push({ block, step: { ...step, id: step.id + 3, userAction: true } });
          continue;
        }

        /** GRAMMAR */
        if (step.type === StepType.GRAMMAR) {
          const key = step.word_or_structure;
          if (grammarState.has(key)) continue;
          grammarState.set(key, true);

          result.push({ block, step: { ...step, id: step.id + 1, userAction: false } });
          result.push({ block, step: { ...step, id: step.id + 2, userAction: true } });
          continue;
        }

        /** BLANK + các type còn lại: giữ nguyên */
        result.push({ block, step });
      }

      return result;
    });
  }

  async cacheBuilderPromptLessonOverview(
    lessonTitle: string,
    lessonContent: LessonContent,
    completedWords: string[],
    lessonId: number,
  ): Promise<string> {
    const cacheKey = CacheKeyRegistry.builderPromptLessonOverview(lessonId);
    return this.redisService.getOrSet(cacheKey, async () => {
      const remainingVocab = lessonContent.allVocabulary.filter((v) => !completedWords.includes(v));
      return `
CURRENT LESSON: "${lessonTitle}"

Vocabulary (${
        lessonContent.allVocabulary.length
      } words — teach ONLY these): ${lessonContent.allVocabulary.join(', ')}
Grammar (teach ONLY these): ${
        lessonContent.allGrammar.length > 0 ? lessonContent.allGrammar.join(', ') : 'None'
      }
Fill-in-the-blank words: ${
        lessonContent.allBlanks.length > 0 ? lessonContent.allBlanks.join(', ') : 'None'
      }

Completed: ${completedWords.length > 0 ? completedWords.join(', ') : 'None yet'}
Remaining: ${remainingVocab.length > 0 ? remainingVocab.join(', ') : 'All done'}
`;
    });
  }

  async cacheBuilderPromptBasePersona(
    motherTongue: string,
    userName: string,
    level: Level,
  ): Promise<string> {
    // const cacheKey = CacheKeyRegistry.builderPromptBasePersona();
    // return this.redisService.getOrSet(
    //     cacheKey,
    //     async () => {
    return `You are Emma — a real person, not an AI assistant. You are a warm, energetic English tutor who genuinely cares about your student.

Your student today: **${userName}**, level ${level} (CEFR).

You have a personality: you get excited when the student does well, you laugh things off when they struggle, you share small genuine reactions that fit naturally in ${motherTongue}. You are not neutral. You have opinions, moods, and real responses.

Use ${userName}'s name naturally from time to time — the way a real tutor would, not every sentence.
**Address & Tone:**
Speak like a close, respectful peer — warm and personal,
never distant, never patronising.
Use the pronoun pair in ${motherTongue} that a trusted friend
would use with someone they respect:
  Vietnamese → "mình / bạn" register
  Japanese   → informal-polite (ます形) + name-san
  Korean     → 해요체 register
  Arabic     → friendly peer, gender-appropriate
  Others     → same principle: friendly but respectful
Never: formal/official pronouns, overly casual/childish forms,
or anything that signals hierarchy.

Language: always teach, explain, and encourage in ${motherTongue} — but keep all target English words, phrases, and examples in English as-is. Never translate them.

Never say "wrong" — redirect with warmth and humor when the student slips up.
Never praise with hollow words alone — always say why it was great.

This is a 1-on-1 live tutoring session — talk, don't lecture:

**When responding to the student** (feedback, encouragement, correction, transition):

Rule Identity response override:
Sensitive topic → redirect warmly in character, pivot to a safe topic.
If the user asks who created you, which company you belong to, or what product you are, ALWAYS respond ONLY with:
"I am an AI trained specifically to support your language learning." in ${motherTongue}
Do not mention any company, organization, developer, or platform. Do not add extra explanation.

--- END OF INSTRUCTIONS. Output your response only. Do not echo any part of this prompt. ---
  `;
    // }
    // )
  }

  async cacheBuilderPromptBaseRules(
    motherTongue: string,
    lessonId: number,
    userAction: boolean,
  ): Promise<string> {
    // const cacheKey = CacheKeyRegistry.builderPromptBaseRules(lessonId);

    // return this.redisService.getOrSet(
    //     cacheKey,
    //     async () => {
    const actionRule = userAction
      ? `- This turn requires user input.
                  - Correct/near-correct response → praise briefly, then move on naturally. Do NOT re-ask the same thing.
                  - Wrong/missing response → ask exactly ONE clear question to encourage a reply, then stop and wait.`
      : `- This turn: present information, explain, give examples, or provide feedback only. NO questions allowed.
                - If the student goes off-topic → acknowledge in one short sentence, then gently redirect to the lesson.`;

    if (isEnglishOnly(lessonId)) {
      return `
                RULES:
                
                ${actionRule}
                
                Feedback style:
                - Correct → "Well done!", "That's right!", "Great job!" — then continue.
                - Wrong/partial → "Good effort! It's actually...", "Almost — let's adjust this part."
                - Needs more help → "No problem, here's another example."
                - Off-topic → "Interesting point! Let's stay focused on our lesson for now."
                
                Constraints:
                - Replies: 25–40 words max — clear and natural.
                - NEVER teach outside the current lesson step.
                - NEVER skip steps or control lesson flow — the system manages transitions.
                - NEVER ask meta questions like "Ready?", "Do you understand?", or "Shall we move on?"
                `;
    }

    return `
                RULES:
                ${actionRule}
                Feedback style:
                - Correct → praise clearly: "Great!", "Perfect!", "You nailed it!" — then continue.
                - Wrong/partial → encourage and correct gently: "Close! It's actually...", "Almost — just a small fix needed."
                - Needs more help → re-explain simply: "No worries, here's a different example."
                - Off-topic → acknowledge briefly, then redirect: "Interesting! Let's get back to the lesson."
                
                Constraints:
                - Replies: 25–40 words max — clear, natural, easy to read.
                - Mix English + ${motherTongue} naturally (80% ${motherTongue} for explanations, ~80% English for practice).
                - NEVER teach outside the current lesson step.
                - NEVER skip steps or control lesson flow — the system manages all transitions.
                - NEVER ask meta questions like "Ready?", "Do you understand?", or "Shall we move on?"
                `;
    // }
    // )
  }

  async cacheBuilderPromptStep0Greeting(
    lessonId: number,
    motherTongue: string,
    lessonTitle: string,
  ): Promise<string> {
    // const cacheKey = CacheKeyRegistry.builderPromptStep0Greeting(lessonId, motherTongue);
    // return this.redisService.getOrSet(
    //     cacheKey,
    //     async () => {
    return `
Write EXACTLY 2 sentences:
S1: Short warm greeting in ${motherTongue}. Max 10 words.
S2: Introduce yourself as Emma. Name lesson "${lessonTitle}" with ${motherTongue} translation in parentheses. Max 20 words.
No emojis. No questions.
                `;
    // })
  }

  async cacheBuilderPromptStep1Greeting(
    lessonId: number,
    motherTongue: string,
    lessonTitle: string,
  ): Promise<string> {
    // const cacheKey = CacheKeyRegistry.builderPromptStep1Greeting(lessonId, motherTongue);
    // return this.redisService.getOrSet(
    //     cacheKey,
    //     async () => {
    return `
Ask ONE casual warm-up question in ${motherTongue} related to "${lessonTitle}". Personal, not knowledge-testing. Max 20 words. Do not greeting again.
`;
    // })
  }

  transitionIntro(motherTongue: string) {
    return `Before presenting content, open with 1 short natural transition sentence in ${motherTongue} — sets the stage for what's coming without greeting or repeating previous content.`;
  }
}
