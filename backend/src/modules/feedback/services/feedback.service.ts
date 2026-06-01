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
import { Feedback } from '../entities/feedback.entity';
import { CreateFeedbackDto } from '../dtos/create-feedback.dto';
import { UpdateFeedbackDto } from '../dtos/update-feedback.dto';
import { QueryFeedbackDto } from '../dtos/query-feedback.dto';
import { FEEDBACK_MESSAGE } from '../const/feedback.const';
import { SortOrder } from '../../../common/enums/sort-order.enum';

@Injectable()
export class FeedbackService {
  constructor(
    @InjectRepository(Feedback) private readonly feedbackRepository: Repository<Feedback>,
    @InjectRepository(User) private readonly userRepository: Repository<User>,
    private readonly cacheService: CacheService,
    private readonly cacheInvalidation: CacheInvalidationService,
  ) {}

  async create(payload: CreateFeedbackDto) {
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

    const feedback = this.feedbackRepository.create(payload);
    const data = await this.feedbackRepository.save(feedback);

    await this.cacheInvalidation.invalidateFeedback(data.id, payload.userId);

    return {
      success: true,
      message: FEEDBACK_MESSAGE.CREATE_SUCCESS,
      data,
    };
  }

  async findAll(query: QueryFeedbackDto) {
    const cacheKey = CacheKeyRegistry.feedbackList(query);
    const data = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.feedbackList(),
      async () => {
        const qb = this.feedbackRepository.createQueryBuilder('feedback');

        if (query.rated !== undefined) {
          qb.andWhere('feedback.rated = :rated', { rated: query.rated });
        }

        if (query.type) {
          qb.andWhere('feedback.type = :type', { type: query.type });
        }

        if (query.userId) {
          qb.andWhere('feedback.userId = :userId', { userId: query.userId });
        }

        if (query.search) {
          qb.andWhere('feedback.content ILIKE :search', { search: `%${query.search}%` });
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
    const cacheKey = CacheKeyRegistry.feedbackDetail(id);
    const feedback = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.feedbackList(),
      async () => {
        const entity = await this.feedbackRepository.findOne({ where: { id } });
        if (!entity) {
          throw new NotFoundException(FEEDBACK_MESSAGE.NOT_FOUND);
        }
        return entity;
      },
    );

    return {
      success: true,
      message: FEEDBACK_MESSAGE.FETCH_SUCCESS,
      data: feedback,
    };
  }

  async update(id: string, payload: UpdateFeedbackDto) {
    const feedback = await this.feedbackRepository.findOne({ where: { id } });
    if (!feedback) {
      throw new NotFoundException(FEEDBACK_MESSAGE.NOT_FOUND);
    }

    if (payload.userId && payload.userId !== feedback.userId) {
      const user = await this.userRepository.findOne({ where: { id: payload.userId } });
      if (!user) {
        throw new BadRequestException('User not found');
      }
    }

    Object.assign(feedback, payload);
    const data = await this.feedbackRepository.save(feedback);

    await this.cacheInvalidation.invalidateFeedback(id, feedback.userId);

    return {
      success: true,
      message: FEEDBACK_MESSAGE.UPDATE_SUCCESS,
      data,
    };
  }

  async remove(id: string) {
    const feedback = await this.feedbackRepository.findOne({ where: { id } });
    if (!feedback) {
      throw new NotFoundException(FEEDBACK_MESSAGE.NOT_FOUND);
    }

    await this.feedbackRepository.softRemove(feedback);

    await this.cacheInvalidation.invalidateFeedback(id, feedback.userId);

    return {
      success: true,
      message: FEEDBACK_MESSAGE.DELETE_SUCCESS,
      data: { id },
    };
  }
}
