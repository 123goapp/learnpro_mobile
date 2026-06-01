export interface ISpeakProgressSnapshot {
  userId: string;
  lessonId: number;
  currentWordId?: number;
  latestVoiceWordId?: number;
  voiceFileUrl?: string;
  voiceFilePath?: string;
  learnedWordIds: number[];
  completionPercentage: number;
  completionStatus?: boolean;
  updatedAt?: Date;
}
