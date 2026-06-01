import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { API_MESSAGE } from '../../../common/constants/api-message.constant';
import { buildPagination } from '../../../common/utils/pagination.util';
import { CacheInvalidationService } from '../../../common/cache/cache-invalidation.service';
import { CacheService } from '../../../common/cache/cache.service';
import { CacheKeyRegistry } from '../../../common/cache/cache-key.registry';
import { CacheTtlRegistry } from '../../../common/cache/cache-ttl.registry';
import { Device } from '../../device/entities/device.entity';
import { User } from '../../user/entities/user.entity';
import { Session } from '../entities/session.entity';
import { CreateSessionDto } from '../dtos/create-session.dto';
import { UpdateSessionDto } from '../dtos/update-session.dto';
import { QuerySessionDto } from '../dtos/query-session.dto';
import { SESSION_MESSAGE } from '../const/session.const';

@Injectable()
export class SessionService {
  constructor(
    @InjectRepository(Session) private readonly sessionRepository: Repository<Session>,
    @InjectRepository(User) private readonly userRepository: Repository<User>,
    @InjectRepository(Device) private readonly deviceRepository: Repository<Device>,
    private readonly cacheService: CacheService,
    private readonly cacheInvalidation: CacheInvalidationService,
  ) {}

  async create(payload: CreateSessionDto) {
    const user = await this.userRepository.findOne({ where: { id: payload.userId } });
    if (!user) {
      throw new BadRequestException('User not found');
    }

    const device = await this.deviceRepository.findOne({ where: { id: payload.deviceId } });
    if (!device) {
      throw new BadRequestException('Device not found');
    }

    const session = this.sessionRepository.create({
      ...payload,
      isRevoked: payload.isRevoked ?? false,
    });

    const data = await this.sessionRepository.save(session);

    await Promise.all([
      this.cacheInvalidation.invalidateUserSessions(payload.userId),
      this.cacheInvalidation.invalidateSession(data.id),
    ]);

    return {
      success: true,
      message: SESSION_MESSAGE.CREATE_SUCCESS,
      data,
    };
  }

  async findAll(query: QuerySessionDto) {
    const cacheKey = CacheKeyRegistry.sessionList(query);
    const data = await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const qb = this.sessionRepository.createQueryBuilder('session');

        if (query.userId) {
          qb.andWhere('session.userId = :userId', { userId: query.userId });
        }

        if (query.deviceId) {
          qb.andWhere('session.deviceId = :deviceId', { deviceId: query.deviceId });
        }

        if (query.isRevoked !== undefined) {
          qb.andWhere('session.isRevoked = :isRevoked', { isRevoked: query.isRevoked });
        }

        if (query.search) {
          qb.andWhere('session.refreshTokenHash ILIKE :search', { search: `%${query.search}%` });
        }

        return buildPagination(qb, query);
      },
      { ttl: CacheTtlRegistry.sessionList() },
    );

    return {
      success: true,
      message: API_MESSAGE.FETCH_SUCCESS,
      data,
    };
  }

  async findOne(id: string) {
    const cacheKey = CacheKeyRegistry.sessionDetail(id);
    const session = await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const entity = await this.sessionRepository.findOne({ where: { id } });
        if (!entity) {
          throw new NotFoundException(SESSION_MESSAGE.NOT_FOUND);
        }
        return entity;
      },
      { ttl: CacheTtlRegistry.sessionDetail() },
    );

    return {
      success: true,
      message: SESSION_MESSAGE.FETCH_SUCCESS,
      data: session,
    };
  }

  async update(id: string, payload: UpdateSessionDto) {
    const session = await this.sessionRepository.findOne({ where: { id } });
    if (!session) {
      throw new NotFoundException(SESSION_MESSAGE.NOT_FOUND);
    }

    if (payload.userId && payload.userId !== session.userId) {
      const user = await this.userRepository.findOne({ where: { id: payload.userId } });
      if (!user) {
        throw new BadRequestException('User not found');
      }
    }

    if (payload.deviceId && payload.deviceId !== session.deviceId) {
      const device = await this.deviceRepository.findOne({ where: { id: payload.deviceId } });
      if (!device) {
        throw new BadRequestException('Device not found');
      }
    }

    Object.assign(session, payload);
    const data = await this.sessionRepository.save(session);

    await Promise.all([
      this.cacheInvalidation.invalidateUserSessions(session.userId),
      this.cacheInvalidation.invalidateSession(session.id),
    ]);

    return {
      success: true,
      message: SESSION_MESSAGE.UPDATE_SUCCESS,
      data,
    };
  }

  async remove(id: string) {
    const session = await this.sessionRepository.findOne({ where: { id } });
    if (!session) {
      throw new NotFoundException(SESSION_MESSAGE.NOT_FOUND);
    }

    await this.sessionRepository.softRemove(session);

    await Promise.all([
      this.cacheInvalidation.invalidateUserSessions(session.userId),
      this.cacheInvalidation.invalidateSession(session.id),
    ]);

    return {
      success: true,
      message: SESSION_MESSAGE.DELETE_SUCCESS,
      data: { id },
    };
  }
}
