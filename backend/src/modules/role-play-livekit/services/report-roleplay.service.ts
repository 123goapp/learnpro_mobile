import { Injectable } from '@nestjs/common';
import { FilterReportRoleplayDTO } from '../dto/report-roleplay-livekit.dto';

@Injectable()
export class ReportRoleplayLivekitService {
  constructor() {}

  // async createReportRoleplay(dto: ReportRoleplayDTO) {
  //   throw new NotImplementedException('Report roleplay is disabled (entity removed)');
  // }

  async getListReportRoleplay(filter: FilterReportRoleplayDTO) {
    if (filter) {
      return [];
    }
    return [];
  }
}
