import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { API_MESSAGE } from '../../../common/constants/api-message.constant';
import { buildPagination } from '../../../common/utils/pagination.util';
import { CacheService } from '../../../common/cache/cache.service';
import { CacheKeyRegistry } from '../../../common/cache/cache-key.registry';
import { CacheTtlRegistry } from '../../../common/cache/cache-ttl.registry';
import { CacheInvalidationService } from '../../../common/cache/cache-invalidation.service';
import { Device } from '../entities/device.entity';
import { CreateDeviceDto } from '../dtos/create-device.dto';
import { UpdateDeviceDto } from '../dtos/update-device.dto';
import { QueryDeviceDto } from '../dtos/query-device.dto';
import { DEVICE_MESSAGE } from '../const/device.const';

@Injectable()
export class DeviceService {
  constructor(
    @InjectRepository(Device) private readonly deviceRepository: Repository<Device>,
    private readonly cacheService: CacheService,
    private readonly cacheInvalidation: CacheInvalidationService,
  ) {}

  async create(payload: CreateDeviceDto) {
    const existing = await this.deviceRepository.findOne({
      where: { deviceId: payload.deviceId },
    });
    if (existing) {
      throw new BadRequestException('Device ID already exists');
    }

    const device = this.deviceRepository.create(payload);
    const data = await this.deviceRepository.save(device);
    await this.cacheInvalidation.invalidateDevice(data.id);

    return {
      success: true,
      message: DEVICE_MESSAGE.CREATE_SUCCESS,
      data,
    };
  }

  async findAll(query: QueryDeviceDto) {
    const cacheKey = CacheKeyRegistry.deviceList(query);
    const data = await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const qb = this.deviceRepository.createQueryBuilder('device');

        if (query.deviceId) {
          qb.andWhere('device.deviceId ILIKE :deviceId', { deviceId: `%${query.deviceId}%` });
        }

        if (query.deviceCategory) {
          qb.andWhere('device.deviceCategory = :deviceCategory', {
            deviceCategory: query.deviceCategory,
          });
        }

        if (query.provider) {
          qb.andWhere('device.provider = :provider', { provider: query.provider });
        }

        if (query.search) {
          qb.andWhere('device.deviceId ILIKE :search', { search: `%${query.search}%` });
        }

        return buildPagination(qb, query);
      },
      { ttl: CacheTtlRegistry.deviceList() },
    );

    return {
      success: true,
      message: API_MESSAGE.FETCH_SUCCESS,
      data,
    };
  }

  async findOne(id: string) {
    const cacheKey = CacheKeyRegistry.deviceDetail(id);
    const device = await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const entity = await this.deviceRepository.findOne({ where: { id } });
        if (!entity) {
          throw new NotFoundException(DEVICE_MESSAGE.NOT_FOUND);
        }
        return entity;
      },
      { ttl: CacheTtlRegistry.deviceDetail() },
    );

    return {
      success: true,
      message: DEVICE_MESSAGE.FETCH_SUCCESS,
      data: device,
    };
  }

  async update(id: string, payload: UpdateDeviceDto) {
    const device = await this.deviceRepository.findOne({ where: { id } });
    if (!device) {
      throw new NotFoundException(DEVICE_MESSAGE.NOT_FOUND);
    }

    if (payload.deviceId && payload.deviceId !== device.deviceId) {
      const existing = await this.deviceRepository.findOne({
        where: { deviceId: payload.deviceId },
      });
      if (existing) {
        throw new BadRequestException('Device ID already exists');
      }
    }

    Object.assign(device, payload);
    const data = await this.deviceRepository.save(device);
    await this.cacheInvalidation.invalidateDevice(id);

    return {
      success: true,
      message: DEVICE_MESSAGE.UPDATE_SUCCESS,
      data,
    };
  }

  async remove(id: string) {
    const device = await this.deviceRepository.findOne({ where: { id } });
    if (!device) {
      throw new NotFoundException(DEVICE_MESSAGE.NOT_FOUND);
    }

    await this.deviceRepository.softRemove(device);
    await this.cacheInvalidation.invalidateDevice(id);

    return {
      success: true,
      message: DEVICE_MESSAGE.DELETE_SUCCESS,
      data: { id },
    };
  }
}
