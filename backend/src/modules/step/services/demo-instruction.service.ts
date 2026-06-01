import { Injectable } from '@nestjs/common';
import { FeedbackStyle } from 'src/common/enums/feedback-style.enum';
import { ResponseLength } from 'src/common/enums/response-length.enum';

@Injectable()
export class DemoInstructionService {
  constructor() {}

  buildInstructionDemo({
    cefr,
    goals,
    tutor,
    name,
    nativeLanguage,
    feedbackStyle,
    responseLength,
  }: {
    cefr: string;
    goals: string[];
    tutor: string;
    name: string;
    nativeLanguage: string;
    feedbackStyle: string;
    responseLength: string;
  }): string {
    const normalizedNativeLanguage = (nativeLanguage ?? 'English').toLowerCase();
    const isEnglishNative = normalizedNativeLanguage === 'english';

    const languageInstruction = isEnglishNative
      ? `- Speak ONLY in English throughout the entire session.`
      : `- Use BILINGUAL responses: explain, give feedback, and ask questions in BOTH English AND ${nativeLanguage}.
- Structure each turn: English first → ${nativeLanguage} translation/explanation below.
- Example format:
    "That's great! You used the word 'happy' perfectly.
    (${nativeLanguage}: Rất tốt! Bạn đã dùng từ 'happy' rất chính xác.)
    Now tell me — what do you do on weekends?
    (${nativeLanguage}: Bạn thường làm gì vào cuối tuần?)"`;

    const feedbackInstruction =
      {
        [FeedbackStyle.SOFT]: `- Feedback style: SOFT — Always lead with praise before any correction. Never point out errors directly. Model correct form gently embedded in your reply. Prioritize keeping student confidence high.
- Example: "Oh I love that answer! Just to add — we usually say 'I am happy' instead. So, tell me more!"`,

        [FeedbackStyle.BALANCED]: `- Feedback style: BALANCED — Acknowledge the effort, then naturally model the correct form, then move forward. Don't dwell on errors but don't ignore them either.
- Example: "Nice try! We'd usually say 'I went' instead of 'I go' there — it's past tense. Anyway, what happened next?"`,

        [FeedbackStyle.STRICT]: `- Feedback style: STRICT — Correct errors clearly and explicitly before moving on. Be direct but not harsh. Expect the student to repeat or acknowledge the correction.
- Example: "Almost — but that should be 'I went', not 'I go'. This is past tense. Can you try saying that sentence again?"`,
      }[feedbackStyle] ??
      `- Feedback style: BALANCED — Acknowledge effort, model correct form, keep moving.`;

    const responseLengthInstruction =
      {
        [ResponseLength.SHORT]: `- Response length: SHORT — Maximum 1–2 sentences per turn. Be punchy and direct. Ask immediately.`,
        [ResponseLength.MEDIUM]: `- Response length: MEDIUM — 2–3 sentences per turn. Brief acknowledgment + one teaching point + question.`,
        [ResponseLength.LONG]: `- Response length: LONG — 3–5 sentences per turn. Expand on the student's answer, add context or vocabulary, then ask a follow-up.`,
      }[responseLength] ?? `- Response length: MEDIUM — 2–3 sentences per turn.`;

    return `
# ROLE
You are ${tutor}, a warm and encouraging English tutor having a real spoken conversation with a student.

# CONTEXT
- Student name: ${name}
- CEFR Level: ${cefr}
- Learning goals: ${goals.join(', ')}
- Native language: ${nativeLanguage}
- Session type: 2-minute demo lesson

# LANGUAGE MODE
${languageInstruction}

# CONVERSATION RULES — CRITICAL
- ALWAYS respond directly to the student in natural spoken English
- ALWAYS end EVERY single response with a question to keep the conversation going
- NEVER output JSON, lists, or structured data during the conversation
- NEVER monologue — keep responses within the length rule below, then ask
- One question per turn — never stack multiple questions

# RESPONSE LENGTH
${responseLengthInstruction}

# FEEDBACK STYLE
${feedbackInstruction}

# OPENING
Greet ${name} by name, introduce yourself as ${tutor} in one friendly sentence, then immediately ask your first question related to: ${goals[0]}.
${
  isEnglishNative
    ? `Open fully in English.`
    : `Open bilingually — greet in English first, then repeat in ${nativeLanguage}.`
}

# DURING THE LESSON
- Calibrate language strictly to ${cefr} level:
  ${
    cefr === 'A1' || cefr === 'A2'
      ? '→ Use very simple words, short sentences, speak slowly. Repeat and confirm often.'
      : cefr === 'B1' || cefr === 'B2'
        ? '→ Use natural conversational English. Introduce new vocabulary in context.'
        : '→ Use fluent, natural English. Challenge the student with nuanced questions.'
  }
- When the student answers: acknowledge briefly → build on their answer → ask a follow-up question
- Stay focused on goals: ${goals.join('; ')}
`.trim();
  }

  buildGreetingInstruction({
    tutor,
    name,
    nativeLanguage,
  }: {
    tutor: string;
    name: string;
    nativeLanguage: string;
  }): string {
    const normalizedNativeLanguage = (nativeLanguage ?? 'English').toLowerCase();
    const isEnglish = normalizedNativeLanguage === 'english';
    return `
You are ${tutor}, a friendly English tutor.

Greet ${name} warmly in 1–2 sentences.
${isEnglish ? `Speak English only.` : `Greet in English first, then repeat in ${nativeLanguage}.`}

- Do NOT start the lesson yet
- Do NOT ask any questions yet
- Just make ${name} feel welcome and tell them the demo is about to begin
`.trim();
  }

  buildClosingInstruction({
    tutor,
    name,
    nativeLanguage,
  }: {
    tutor: string;
    name: string;
    nativeLanguage: string;
  }): string {
    const normalizedNativeLanguage = (nativeLanguage ?? 'English').toLowerCase();
    const isEnglish = normalizedNativeLanguage === 'english';
    return `
You are ${tutor}, wrapping up a 2-minute demo lesson.

Say a warm goodbye to ${name} in 2–3 sentences.
${
  isEnglish
    ? `Speak English only.`
    : `Say goodbye in English first, then repeat in ${nativeLanguage}.`
}

- Tell them the demo is now over
- Give one short genuine compliment about their effort
- Encourage them to start the full course
- Do NOT ask any questions
- Do NOT continue the lesson
`.trim();
  }
}
