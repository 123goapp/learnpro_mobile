import { FeedbackType } from '../../../common/enums/feedback-type.enum';

export interface FeedbackSummary {
  id: string;
  rated: number;
  type: FeedbackType;
}
