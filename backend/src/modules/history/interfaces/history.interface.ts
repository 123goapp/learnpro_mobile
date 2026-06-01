import { LessonBlockEnum } from '../history.constant';

export interface ILessonChildQuestion {
  id: number;
  question: string;
  // audio: string;
  // video: string;
  answer: string[];
  voiceType?: string;
  translateQuestion?: string;
  hint?: string;
  speed?: string;
  isReport?: boolean;
  blockType?: number; // Assuming blockType is a number, adjust as necessary
  userAnswer?: string | null; // Optional, based on previous context
}

export interface ITaskStatus {
  id: number;
  question: string | null;
  required?: boolean;
  completed?: boolean;
  lessonChildQuestions?: ILessonChildQuestion[];
}

export interface ILessonChildWithTaskStatus {
  id: number;
  title: string;
  subTitle: string;
  difficulty: string;
  conversationCount: number;
  durationMinutes: string; // Assuming string as per previous context
  imageRoleplay: string;
  blockTypeCurrent?: number; // Assuming blockTypeCurrent is a number, adjust as necessary
  tasks: ITaskStatus[];
}

export interface IQuestionStatus {
  id: number;
  questionText: string;
  audioUrl: string | null;
  videoUrl: string | null;
  suggestionAnswer: string;
  similarityThreshold: number;
  feedbackTiers: string;
  // status: boolean;
}

export interface ISubTopicStatus {
  id: number;
  name: string;
  difficulty: string;
  imageThumb: string;
  isActive: boolean;
  viewable: boolean;
  questions: IQuestionStatus[];
}

export interface ILessonInfo {
  currentLessonTitle?: string;
  currentLesson?: number;
  currentLessonId?: number;
  orderCurrentLesson?: number;
  unitCurrentLesson?: number;
  levelCurrentLesson?: number;
  totalLessonsInLevel?: number;
  totalWords?: number;
  totalGrammars: number;
  totalCompletedLessons?: number;
  // totalQuestions: number;
  nextLesson?: string;
  idNextLesson?: number;
  orderNextLesson?: number;
  unitNextLesson?: number;
  levelNextLesson?: number;
  statusNextLesson?: boolean;
}

export interface ILatestLessonDto {
  lessonId: number;
  lessonTitle: string;
  lessonOrder: number;
  unitId: number;
  unitLevelId: number;
  blockTypeCurrent?: LessonBlockEnum;
  status: boolean;
  completionStatus?: boolean;
}
export interface ILearningLessonStatus {
  // lessonStatus: boolean;
  data?: ILessonInfo;
}

export interface ISubTopicResStatus {
  subTopicStatus: boolean;
}
