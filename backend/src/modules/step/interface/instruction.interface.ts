import { UserIntent } from '@modules/history/services/histories-learning.service';
import { StepType } from '../entities/step.entity';

export interface EvaluationContext {
  type: 'vocabulary' | 'grammar' | 'blank' | 'conversation' | 'greeting';
  target: string;
  intent: UserIntent | null; // ← giữ nguyên UserIntent
  expectedAnswer?: string;
}
export interface StepMetadata {
  stepId?: number;
  stepType?: StepType;
  word?: string;
  lessonId: number;
  userId: number;
  progressPercentage?: number;
  lessonCompleted?: boolean;
  userAction: boolean;
}

export interface LessonContent {
  allVocabulary: string[];
  allGrammar: string[];
  allBlanks: string[];
}

export type VocabTaskType =
  | 'recognition'
  | 'understanding'
  | 'recall'
  | 'production'
  | 'speaking'
  | 'context_game';

export interface NextInstructionResponse {
  instruction: string;
  taskInstruction: string;
  hasHistory: boolean;
  currentStep:
    | {
        stepId: number;
        blockId: number;
        type: string;
        word: string;
        isCompleted: boolean;
        subTaskOrder: number;
        userAction: boolean; // ← THÊM MỚI
      }
    | { type: 'completed' };
  summary: {
    totalSteps: number;
    completedSteps: number;
    completedWords: string[];
    progressPercentage: number;
  };
}
