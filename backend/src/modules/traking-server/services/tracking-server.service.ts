import { User } from '@modules/user/entities/user.entity';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { buildPagination } from 'src/common/utils/pagination.util';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { CreateTimeConnectLivekitDto } from '../dtos/create-time-connect-livekit.dto';
import { CreateTimeResponseLivekitDto } from '../dtos/create-time-response-livekit.dto';
import { QueryTimeLivekitDto } from '../dtos/query-time-livekit.dto';
import { TimeConnectLivekit } from '../entities/time-connect-livekit.entity';
import { TimeResponseLivekit } from '../entities/time-response-livekit.entity';

@Injectable()
export class TrackingServerService {
  constructor(
    @InjectRepository(TimeConnectLivekit)
    private readonly timeConnectRepo: Repository<TimeConnectLivekit>,
    @InjectRepository(TimeResponseLivekit)
    private readonly timeResponseRepo: Repository<TimeResponseLivekit>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
  ) {}

  async createTimeConnect(payload: CreateTimeConnectLivekitDto) {
    const entity = this.timeConnectRepo.create(payload);
    return this.timeConnectRepo.save(entity);
  }

  async createTimeResponse(payload: CreateTimeResponseLivekitDto) {
    const entity = this.timeResponseRepo.create(payload);
    return this.timeResponseRepo.save(entity);
  }

  async listTimeConnect(query: QueryTimeLivekitDto) {
    const qb = this.timeConnectRepo
      .createQueryBuilder('t')
      .leftJoin(User, 'u', 'u.id = t.userId')
      .addSelect(['u.id', 'u.email', 'u.name', 'u.paymentStatus']);

    this.applyFilters(qb, query);
    qb.orderBy('t.createdAt', 'DESC');

    return buildPagination(qb as unknown as SelectQueryBuilder<TimeConnectLivekit>, query);
  }

  async listTimeResponse(query: QueryTimeLivekitDto) {
    const qb = this.timeResponseRepo
      .createQueryBuilder('t')
      .leftJoin(User, 'u', 'u.id = t.userId')
      .addSelect(['u.id', 'u.email', 'u.name', 'u.paymentStatus']);

    this.applyFilters(qb, query);
    qb.orderBy('t.createdAt', 'DESC');

    return buildPagination(qb as unknown as SelectQueryBuilder<TimeResponseLivekit>, query);
  }

  async exportTimeConnect(query: QueryTimeLivekitDto) {
    const qb = this.timeConnectRepo
      .createQueryBuilder('t')
      .leftJoin(User, 'u', 'u.id = t.userId')
      .select([
        't.id as id',
        't.userId as "userId"',
        't.timeConnect as "timeConnect"',
        't.typeLivekit as "typeLivekit"',
        't.paymentStatus as "paymentStatus"',
        't.isError as "isError"',
        't.createdAt as "createdAt"',
        'u.email as email',
        'u.name as name',
      ]);

    this.applyFilters(qb, query);
    qb.orderBy('t.createdAt', 'DESC');

    const rows = await qb.getRawMany<Record<string, unknown>>();
    return this.toCsvBuffer(rows);
  }

  async exportTimeResponse(query: QueryTimeLivekitDto) {
    const qb = this.timeResponseRepo
      .createQueryBuilder('t')
      .leftJoin(User, 'u', 'u.id = t.userId')
      .select([
        't.id as id',
        't.userId as "userId"',
        't.timeResponse as "timeResponse"',
        't.typeLivekit as "typeLivekit"',
        't.paymentStatus as "paymentStatus"',
        't.isError as "isError"',
        't.createdAt as "createdAt"',
        'u.email as email',
        'u.name as name',
      ]);

    this.applyFilters(qb, query);
    qb.orderBy('t.createdAt', 'DESC');

    const rows = await qb.getRawMany<Record<string, unknown>>();
    return this.toCsvBuffer(rows);
  }

  private applyFilters(qb: SelectQueryBuilder<unknown>, query: QueryTimeLivekitDto) {
    if (query.userId) qb.andWhere('t.userId = :userId', { userId: query.userId });
    if (query.typeLivekit)
      qb.andWhere('t.typeLivekit = :typeLivekit', { typeLivekit: query.typeLivekit });
    if (query.paymentStatus)
      qb.andWhere('t.paymentStatus = :paymentStatus', { paymentStatus: query.paymentStatus });
    if (query.isError !== undefined)
      qb.andWhere('t.isError = :isError', { isError: query.isError });
    if (query.email) qb.andWhere('u.email ILIKE :email', { email: `%${query.email}%` });
    if (query.name) qb.andWhere('u.name ILIKE :name', { name: `%${query.name}%` });
    if (query.fromDate) qb.andWhere('t.createdAt >= :fromDate', { fromDate: query.fromDate });
    if (query.toDate) qb.andWhere('t.createdAt <= :toDate', { toDate: query.toDate });
    if (query.search) {
      qb.andWhere(
        '(u.email ILIKE :search OR u.name ILIKE :search OR CAST(t.userId AS TEXT) ILIKE :search)',
        {
          search: `%${query.search}%`,
        },
      );
    }
  }

  private toCsvBuffer(rows: Record<string, unknown>[]) {
    if (!rows.length) return Buffer.from('', 'utf-8');

    const headers = Object.keys(rows[0]);
    const escapeCsv = (value: unknown) => {
      const str = String(value ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const lines = [
      headers.join(','),
      ...rows.map((row) => headers.map((h) => escapeCsv(row[h])).join(',')),
    ];

    return Buffer.from(lines.join('\n'), 'utf-8');
  }
}
