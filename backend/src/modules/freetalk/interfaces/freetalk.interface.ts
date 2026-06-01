import { FreetalkUserType } from '../const/freetalk.const';

export interface FreetalkSummaryResult {
  name: string;
  icon: string;
}

export interface FreetalkMessageItem {
  id: number;
  historyId: string;
  userType?: FreetalkUserType;
  text?: string;
  sequence: number;
  createdAt: Date;
}
