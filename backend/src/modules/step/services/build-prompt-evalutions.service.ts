import { Injectable } from '@nestjs/common';
import { StepType } from '../entities/step.entity';
import { EvaluationContext } from '../interface/instruction.interface';

@Injectable()
export class BuildPromptEvalutionsService {
  constructor() {}

  buildPromptGreetingHello(motherTongue: string = 'English', lessonTitle: string): string {
    return `Write EXACTLY 2 sentences:
S1: Short warm greeting in ${motherTongue}. Max 10 words.
S2: Introduce yourself as Emma. Name lesson "${lessonTitle}" with ${motherTongue} translation in parentheses. Max 20 words.
No emojis. No questions.`;
  }

  buildPromtIceBreaker(motherTongue: string = 'English', lessonTitle: string): string {
    return `
Ask ONE casual warm-up question in ${motherTongue} related to "${lessonTitle}". Personal, not knowledge-testing. Max 20 words.`;
  }

  builderPromptEvaluationEachStepType(stepType: StepType) {
    switch (stepType) {
      case StepType.GREETING:
        return ``;

      case StepType.VOCABULARY:
        return ``;

      case StepType.CONVERSATION:
        return ``;

      case StepType.BLANK:
        return ``;

      case StepType.GRAMMAR:
        return ``;

      default:
        return ``;
    }
  }

  buildGreetingEvaluationPrompt(
    userResponse: string = 'English',
    motherTongue: string,
    lessonTitle: string,
    context: EvaluationContext,
  ): string {
    return `
    ${
      context.intent.intent === 'off_topic'
        ? `Student said: "${userResponse}". Acknowledge briefly in ${motherTongue}. Redirect to "${lessonTitle}". Max 45 words. - Do not ask the student to retry`
        : `Student said: "${userResponse}". React in ${motherTongue} (1 sentence). Bridge to "${lessonTitle}" (1 sentence). Max 40 words. Do NOT correct errors. - Do not ask the student to retry`
    }
`;
  }

  builderPromptVocabularyIntroStep(
    targetWord: string,
    wordMeaning: string,
    motherTongue: string,
  ): string {
    return `
      Introduce word "${targetWord}" (${wordMeaning}).
Part 1: Brief transition from what we discussed (max 12 words, ${motherTongue}).
Part 2: Present "${targetWord}" + meaning "${wordMeaning}" + real-life usage note (max 28 words, ${motherTongue}).
Do NOT give example sentence yet.
    `;
  }

  builderPromptOnTopicGreeting(
    userResponse: string,
    motherTongue: string,
    lessonTitle: string,
  ): string {
    return `
      Student said: "${userResponse}". React in ${motherTongue} (1 sentence). Bridge to "${lessonTitle}" (1 sentence). Announce starting vocabulary (1 sentence). Max 40 words. Do NOT correct errors.
    `;
  }

  buidlerPromptOffTopicGreeting(
    userResponse: string,
    motherTongue: string,
    lessonTitle: string,
  ): string {
    return `
      Student said: "${userResponse}". Acknowledge briefly in ${motherTongue}. Redirect to "${lessonTitle}". Announce vocabulary. Max 45 words.
    `;
  }

  builderPromptExampleSentenceVocabularyStep(targetWord: string, motherTongue: string): string {
    return `
      Example for "${targetWord}"
Give ${motherTongue} translation + brief note (max 15 words).
Invite student to make their own sentence using "${targetWord}" in ${motherTongue} (max 15 words). Wait for response.
    `;
  }

  builderPromptAwnserVocabularyStep(targetWord: string, motherTongue: string): string {
    return `
Ask student to make a sentence using "${targetWord}" in ${motherTongue}. Max 25 words. No hints. Wait.
    `;
  }
}
