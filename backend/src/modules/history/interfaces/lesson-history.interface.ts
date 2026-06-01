import { LessonPartEnum } from '../enums/lesson-part.enum';

export interface ILessonHistorySummary {
  userId: string;
  lessonId: number;
  currentPart?: LessonPartEnum | null;
  completionPercentage: number;
  completionStatus?: boolean | null;
  learningCompletionPercentage?: number;
  speakCompletionPercentage?: number;
  roleplayCompletionPercentage?: number;
  createdAt?: Date;
  updatedAt?: Date;
  taskDone?: number;
  vocabDone?: number;
}
