import { IsString } from 'class-validator';

export interface EvaluationResult {
  isCorrect: boolean;
  feedback: string;
  summary?: string;
  strengths?: string;
  improvements?: string;
  encouragement?: string;
}

export interface SubmitStepResponse {
  success: boolean;
  isCorrect: boolean;
  evaluation?: any;
  attemptInfo?: {
    currentAttempt?: number;
    remainingAttempts?: number;
    isLocked?: boolean;
    autoPassedDueToMaxAttempts?: boolean;
  };
  navigation?: any;
  completedSteps?: number;
  totalSteps?: number;
}

export interface NavigationResult {
  shouldMoveNext: boolean;
  isLessonCompleted: boolean;
  nextStep?: any;
  nextBlock?: any;
  nextLesson?: any;
  completedLesson?: any;
  currentStep?: any;
}

// export interface SubmitStepResponse {
//     success: boolean;
//     isCorrect: boolean;
//     evaluation?: {
//         // score: number;
//         feedback?: string;
//         contextualFeedback?: string;
//         suggestions?: string;
//         summary?: string,
//         strengths?: string,
//         improvements?: string,
//         encouragement?: string
//     };
//     attemptInfo?: {
//         currentAttempt: number;
//         remainingAttempts: number;
//         isLocked: boolean;
//         autoPassedDueToMaxAttempts: boolean;
//     };
//     navigation?: {
//         shouldMoveNext: boolean;
//         nextStep?: any;
//         nextBlock?: any;
//         nextLesson?: any;
//         isLessonCompleted: boolean;
//     };
//     wrapup?: {
//         "summary": string,
//         "strengths": string,
//         "improvements": string,
//         "encouragement": string
//     }
// }

export class StepDto {
  @IsString()
  explanation: string;
  @IsString()
  output: string;
}
