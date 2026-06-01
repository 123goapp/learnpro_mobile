export interface ILearningResumeMessage {
  id: number;
  content: string;
  userType: string;
  createdAt: Date;
  sequence?: number;
  metadata?: Record<string, unknown> | null;
}

export interface ILearningResumeState {
  isResumable: boolean;
  userId: string;
  lessonId: number;
  progressId?: number;
  stepId?: number;
  blockType?: number;
  word?: string | null;
  userMessage?: string | null;
  userMessageId?: number;
  aiMessages: ILearningResumeMessage[];
  updatedAt?: Date;
}

export interface IRoleplayResumeMessage {
  id: number;
  content: string;
  createdAt: Date;
  sequence?: number;
}

export interface IRoleplayResumeState {
  isResumable: boolean;
  userId: string;
  lessonId: number;
  historyId?: number;
  aiMessage?: IRoleplayResumeMessage | null;
  updatedAt?: Date;
}
