import { VocabTaskType } from '@modules/step/interface/instruction.interface';

export function isEnglishOnly(lessonId: number): boolean {
  return lessonId >= 36;
}

export function explainLang(motherTongue: string, lessonId: number): string {
  return isEnglishOnly(lessonId) ? 'English' : motherTongue;
}

export function getVocabTaskType(): VocabTaskType {
  const tasks: VocabTaskType[] = ['production'];
  return tasks[Math.floor(Math.random() * tasks.length)];
}
