// src/modules/learning-path/interfaces/learning.interface.ts

export interface LearningLevelInput {
  levelId: number;
  name: number;
  totalUnits: number;
  units: LearningUnitInput[];
}

export interface LearningUnitInput {
  unitId: number; // Add unitId
  title: string;
  lessons: LearningLessonInput[];
}

export interface LearningLessonInput {
  lessonId: number; // Add lessonId
  title: string;
  type: string;
  description: string;
  icon: string;
  order: number;
  completionStatus: boolean;
  completionPercentage: number;
  overallScore?: number;
  learningCompletionPercentage?: number;
  speakCompletionPercentage?: number;
  roleplayCompletionPercentage?: number;
  lastPracticedAt: Date;
  contents: LearningContentInput[];
  questions?: LearningLessonQuestionInput[];
}

export interface LearningContentInput {
  contentId: number; // Add contentId
  title: string;
  description: string;
  exerciseWordsCount: number;
  exerciseGrammarCount: number;
  exercise: string[]; // e.g., ["Learning", "Speak", "Practice"]
  words: LearningWordInput[];
  grammarPoints: LearningGrammarPointInput[];
}

export interface LearningWordInput {
  wordId: number; // Add wordId
  text: string;
  ipa: string;
  pronunciationAudioUrl: string | null;
  meaning?: string; // e.g., "chase"
}

export interface LearningGrammarPointInput {
  grammarPointId: number; // Add grammarPointId
  grammarPoint: string;
  example?: string; // e.g., "chase"
}

export interface LearningLessonQuestionInput {
  questionId: number; // Add questionId
  questionText: string;
  audioUrl: string | null;
  videoUrl: string | null;
  suggestionAnswer: string;
  similarityThreshold: number;
  feedbackTiers: string;
}

export interface IImportLearningData {
  learnings: LearningLevelInput[];
}

export interface ILearningResponse {
  id?: number;
  name: number;
  levelId?: number;
  totalUnits?: number;
  units: LearningUnitInput[];
}

// export interface IImportLearningData {
//   learnings: ILearningResponse[];
// }
