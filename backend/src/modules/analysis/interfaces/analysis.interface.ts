export interface SentenceAnalysisItem {
  sentence: string;
  meaning: string;
}

export interface SentenceAnalysisResult {
  items: SentenceAnalysisItem[];
}

export interface WordAnalysisResult {
  word: string;
  meaning: string;
  example: string;
  ipa: string;
}
