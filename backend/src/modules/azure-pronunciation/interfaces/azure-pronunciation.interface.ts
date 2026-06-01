import { PronunciationAssessmentResult } from '@share/utils/evalution.utils';
import { EvaluationModeEnum } from '@modules/evaluation/const/evaluation.const';

export interface AzurePronunciationAssessRequest {
  audioBuffer?: Buffer;
  audioPath?: string;
  mode: EvaluationModeEnum;
  referenceText?: string;
  sampleRate?: number;
}

export interface AzurePronunciationAssessResponse {
  raw: PronunciationAssessmentResult;
}
