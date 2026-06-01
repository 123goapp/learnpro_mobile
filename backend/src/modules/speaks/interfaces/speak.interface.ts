export interface ILevel {
  levelId: number;
  name: string;
  speaks: ISpeak[];
}

export interface IRootSpeak {
  speaks: ILevel[];
}

export interface ISpeak {
  title: string;
  description: string;
  level: number;
  duration: string;
  thumbnail: string;
  order: number;
  sessions: ISessionSpeaks[];
}

export interface ISessionSpeaks {
  speakId: number;
  name: string;
  order: number;
  steps: IStepContent[];
  introes: IIntro[];
}

export interface IStepContent {
  sessionId: string;
  order: number;
  speakContents: ISpeakStepContents[];
}

export interface ISpeakStepContents {
  stepId: string;
  language: string;
  content: string;
  voice_link: string;
}

export interface IIntro {
  language: string;
  intro: string;
  voiceIntroUrl: string;
}
