import { BlockType, StepType } from 'src/common/cache/cache.service';

export interface IRootLearning {
  learnings: ILearningSeedLevel[];
}

export interface ILearningSeedLevel {
  levelId: number;
  name: string;
  units: ILearningSeedUnit[];
}

export interface ILearningSeedUnit {
  unitId: number;
  title: string;
  description?: string;
  totalLessons?: number;
  lessons: ILearningSeedLesson[];
}

export interface ILearningSeedLesson {
  lessonId: number;
  title: string;
  type: string;
  order: number;
  blocks?: ILearningSeedBlock[];
}

export interface ILearningSeedBlock {
  title: string;
  type: BlockType | string;
  order: number;
  contextConversation?: string;
  studentRole?: string;
  teacherRole?: string;
  steps?: ILearningSeedStep[];
}

export interface ILearningSeedStep {
  title: string;
  type: StepType | string;
  order: number;
  word_or_structure: string;
  maxAttempts?: number;
  userAction?: boolean;
  audio_name?: string;
  audio_link?: string;
  content?: string;
}
