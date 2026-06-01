import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CategoryRoleplay } from '@modules/role-play-livekit/entities/category-roleplay.entity';
import {
  Roleplay,
  TypeRoleplayLearning,
} from '@modules/role-play-livekit/entities/roleplay.entity';
import { CacheService } from './cache.service';
import { CacheKeyRegistry } from './cache-key.registry';

@Injectable()
export class CacheLivekitRoleplayService {
  private readonly CACHE_TTL = {
    ROLEPLAY: 2592000,
  };

  constructor(
    private readonly logger: WinstonLoggerService,
    private readonly redisService: CacheService,
    @InjectRepository(CategoryRoleplay) private readonly categoryRepo: Repository<CategoryRoleplay>,
    @InjectRepository(Roleplay) private readonly roleplayRepo: Repository<Roleplay>,
  ) {}

  async getCacheCategoryQuery(): Promise<CategoryRoleplay[]> {
    const cacheKey = CacheKeyRegistry.categoryRoleplayLivekit();

    return this.redisService.getOrSet(
      cacheKey,
      async () => {
        try {
          return this.categoryRepo.find();
        } catch (error) {
          this.logger.log(`Error getting cache category query ${error}`);
          throw new InternalServerErrorException('Error getting cache category query');
        }
      },
      { ttl: this.CACHE_TTL.ROLEPLAY },
    );
  }

  async getOrSetAllRoleplaysByCatIds(): Promise<Roleplay[]> {
    const cacheKey = CacheKeyRegistry.roleplayAllRoleplaysByCatIds();

    return this.redisService.getOrSet(
      cacheKey,
      async () => {
        try {
          return await this.roleplayRepo
            .createQueryBuilder('rp')
            .where('rp.typeLearning = :typeLearning', {
              typeLearning: TypeRoleplayLearning.ROLEPLAY,
            })
            .leftJoinAndSelect('rp.tasks', 'tasks')
            .orderBy('rp.categoryId', 'ASC')
            .addOrderBy('rp.id', 'ASC')
            .addOrderBy('tasks.taskOrder', 'ASC')
            .getMany();
        } catch (error) {
          this.logger.log(`Error getting cache all roleplays by cat ids: ${error}`);
          throw new InternalServerErrorException('Error getting cache all roleplays by cat ids');
        }
      },
      { ttl: this.CACHE_TTL.ROLEPLAY },
    );
  }

  async getCacheAllRoleplays(): Promise<Roleplay[]> {
    const cacheKey = CacheKeyRegistry.roleplayLivekit();

    return this.redisService.getOrSet(
      cacheKey,
      async () => {
        try {
          return await this.roleplayRepo
            .createQueryBuilder('rp')
            .leftJoinAndSelect('rp.tasks', 'tasks')
            .orderBy('rp.levelId', 'ASC')
            .addOrderBy('rp.id', 'ASC')
            .addOrderBy('tasks.taskOrder', 'ASC')
            .getMany();
        } catch (error) {
          this.logger.log(`Error getting cache all roleplays: ${error}`);
          throw new InternalServerErrorException('Error getting cache all roleplays');
        }
      },
      { ttl: this.CACHE_TTL.ROLEPLAY },
    );
  }

  async getCacheRoleplayDetailLesson(lessonId: number): Promise<Roleplay> {
    const cacheKey = CacheKeyRegistry.roleplayDetailLesson(lessonId);

    return this.redisService.getOrSet(
      cacheKey,
      async () => {
        try {
          return await this.roleplayRepo
            .createQueryBuilder('rp')
            .leftJoinAndSelect('rp.categoryRoleplay', 'categoryRoleplay')
            .leftJoinAndSelect('rp.tasks', 'tasks')
            .where('rp.id = :lessonId', { lessonId })
            .getOne();
        } catch (error) {
          this.logger.log(`Error getting cache roleplay detail lesson: ${error}`);
          throw new InternalServerErrorException('Error getting cache roleplay detail lesson');
        }
      },
      { ttl: this.CACHE_TTL.ROLEPLAY },
    );
  }
}
