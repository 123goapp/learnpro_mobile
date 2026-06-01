import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { API_MESSAGE } from '../../../common/constants/api-message.constant';
import { buildPagination } from '../../../common/utils/pagination.util';
import { CacheService } from '../../../common/cache/cache.service';
import { CacheKeyRegistry } from '../../../common/cache/cache-key.registry';
import { CacheTtlRegistry } from '../../../common/cache/cache-ttl.registry';
import { CacheInvalidationService } from '../../../common/cache/cache-invalidation.service';
import { User } from '../../user/entities/user.entity';
import { Report } from '../entities/report.entity';
import { CreateReportDto } from '../dtos/create-report.dto';
import { UpdateReportDto } from '../dtos/update-report.dto';
import { QueryReportDto } from '../dtos/query-report.dto';
import { REPORT_MESSAGE } from '../const/report.const';
import { SortOrder } from '../../../common/enums/sort-order.enum';

@Injectable()
export class ReportService {
  constructor(
    @InjectRepository(Report) private readonly reportRepository: Repository<Report>,
    @InjectRepository(User) private readonly userRepository: Repository<User>,
    private readonly cacheService: CacheService,
    private readonly cacheInvalidation: CacheInvalidationService,
  ) {}

  async create(payload: CreateReportDto) {
    const user = await this.userRepository.findOne({ where: { id: payload.userId } });
    if (!user) {
      throw new BadRequestException('User not found');
    }

    const hasContent = !!payload.content?.trim();
    const hasType = !!payload.type;

    if (!hasContent && !hasType) {
      return {
        success: true,
        message: 'Skipped: no content or type to save',
        data: null,
      };
    }

    const report = this.reportRepository.create(payload);
    const data = await this.reportRepository.save(report);

    await this.cacheInvalidation.invalidateReport(data.id, payload.userId);

    return {
      success: true,
      message: REPORT_MESSAGE.CREATE_SUCCESS,
      data,
    };
  }

  async findAll(query: QueryReportDto) {
    const cacheKey = CacheKeyRegistry.reportList(query);
    const data = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.reportList(),
      async () => {
        const qb = this.reportRepository.createQueryBuilder('report');

        if (query.rate !== undefined) {
          qb.andWhere('report.rate = :rate', { rate: query.rate });
        }

        if (query.type) {
          qb.andWhere('report.type = :type', { type: query.type });
        }

        if (query.userId) {
          qb.andWhere('report.userId = :userId', { userId: query.userId });
        }

        if (query.search) {
          qb.andWhere('report.content ILIKE :search', { search: `%${query.search}%` });
        }

        if (!query.sortBy) {
          query.sortBy = 'createdAt';
          query.sortOrder = query.sortOrder ?? SortOrder.DESC;
        }

        return buildPagination(qb, query);
      },
    );

    return {
      success: true,
      message: API_MESSAGE.FETCH_SUCCESS,
      data,
    };
  }

  async findOne(id: string) {
    const cacheKey = CacheKeyRegistry.reportDetail(id);
    const report = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.reportList(),
      async () => {
        const entity = await this.reportRepository.findOne({ where: { id } });
        if (!entity) {
          throw new NotFoundException(REPORT_MESSAGE.NOT_FOUND);
        }
        return entity;
      },
    );

    return {
      success: true,
      message: REPORT_MESSAGE.FETCH_SUCCESS,
      data: report,
    };
  }

  async update(id: string, payload: UpdateReportDto) {
    const report = await this.reportRepository.findOne({ where: { id } });
    if (!report) {
      throw new NotFoundException(REPORT_MESSAGE.NOT_FOUND);
    }

    if (payload.userId && payload.userId !== report.userId) {
      const user = await this.userRepository.findOne({ where: { id: payload.userId } });
      if (!user) {
        throw new BadRequestException('User not found');
      }
    }

    Object.assign(report, payload);
    const data = await this.reportRepository.save(report);

    await this.cacheInvalidation.invalidateReport(id, report.userId);

    return {
      success: true,
      message: REPORT_MESSAGE.UPDATE_SUCCESS,
      data,
    };
  }

  async remove(id: string) {
    const report = await this.reportRepository.findOne({ where: { id } });
    if (!report) {
      throw new NotFoundException(REPORT_MESSAGE.NOT_FOUND);
    }

    await this.reportRepository.softRemove(report);

    await this.cacheInvalidation.invalidateReport(id, report.userId);

    return {
      success: true,
      message: REPORT_MESSAGE.DELETE_SUCCESS,
      data: { id },
    };
  }
}
