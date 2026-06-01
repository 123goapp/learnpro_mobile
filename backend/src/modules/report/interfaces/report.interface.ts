import { ReportType } from '../../../common/enums/report-type.enum';

export interface ReportSummary {
  id: string;
  rate?: number;
  type?: ReportType;
  content?: string;
}
