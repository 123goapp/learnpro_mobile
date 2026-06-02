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
import { UserService } from '../../user/services/user.service';
import { Profile } from '../../profile/entities/profile.entity';
import { Survey } from '../entities/survey.entity';
import { CreateSurveyDto } from '../dtos/create-survey.dto';
import { UpdateSurveyDto } from '../dtos/update-survey.dto';
import { UpdateSurveyProfileDto } from '../dtos/update-survey-profile.dto';
import { QuerySurveyDto } from '../dtos/query-survey.dto';
import { SURVEY_MESSAGE } from '../const/survey.const';
import { SettingsPlanService } from './setting-plan.service';
import { LearningService } from '@modules/learning/services/learning.service';
import { FolderService } from '@modules/folder/services/folder.service';

@Injectable()
export class SurveyService {
  constructor(
    @InjectRepository(Survey) private readonly surveyRepository: Repository<Survey>,
    @InjectRepository(User) private readonly userRepository: Repository<User>,
    @InjectRepository(Profile) private readonly profileRepository: Repository<Profile>,
    private readonly cacheService: CacheService,
    private readonly cacheInvalidation: CacheInvalidationService,
    private readonly userService: UserService,
    private readonly settingsPlanService: SettingsPlanService,
    private readonly learningService: LearningService,
    private readonly folderService: FolderService,
  ) {}

  async create(payload: CreateSurveyDto) {
    const user = await this.userRepository.findOne({ where: { id: payload.userId } });
    if (!user) {
      throw new BadRequestException('User not found');
    }

    const existing = await this.surveyRepository.findOne({ where: { userId: payload.userId } });
    if (existing) {
      throw new BadRequestException('Survey already exists for this user');
    }

    const survey = this.surveyRepository.create(payload);
    const savedSurvey = await this.surveyRepository.save(survey);

    await this.cacheInvalidation.invalidateSurvey(savedSurvey.id, payload.userId);

    return {
      success: true,
      message: SURVEY_MESSAGE.CREATE_SUCCESS,
      data: savedSurvey,
    };
  }

  async findAll(query: QuerySurveyDto) {
    const cacheKey = CacheKeyRegistry.surveyList(query);
    const data = await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const qb = this.surveyRepository.createQueryBuilder('survey');

        if (query.progress) {
          qb.andWhere('survey.progress ILIKE :progress', { progress: `%${query.progress}%` });
        }

        if (query.userId) {
          qb.andWhere('survey.userId = :userId', { userId: query.userId });
        }

        if (query.search) {
          qb.andWhere('survey.progress ILIKE :search', { search: `%${query.search}%` });
        }

        return buildPagination(qb, query);
      },
      { ttl: CacheTtlRegistry.survey() },
    );

    return {
      success: true,
      message: API_MESSAGE.FETCH_SUCCESS,
      data,
    };
  }

  async findOne(id: string) {
    const cacheKey = CacheKeyRegistry.surveyDetail(id);
    const survey = await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const entity = await this.surveyRepository.findOne({ where: { id } });
        if (!entity) {
          throw new NotFoundException(SURVEY_MESSAGE.NOT_FOUND);
        }
        return entity;
      },
      { ttl: CacheTtlRegistry.survey() },
    );

    return {
      success: true,
      message: SURVEY_MESSAGE.FETCH_SUCCESS,
      data: survey,
    };
  }

  async findByUserIdNullable(userId: string) {
    const cacheKey = CacheKeyRegistry.surveyByUserNullAble(userId);
    return this.cacheService.getOrSet(
      cacheKey,
      async () => {
        return this.surveyRepository.findOne({ where: { userId } });
      },
      { ttl: CacheTtlRegistry.survey() },
    );
  }

  async findByUserId(userId: string) {
    const cacheKey = CacheKeyRegistry.surveyByUser(userId);
    const survey = await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const entity = await this.surveyRepository.findOne({ where: { userId } });
        if (!entity) {
          throw new NotFoundException(SURVEY_MESSAGE.NOT_FOUND);
        }
        return entity;
      },
      { ttl: CacheTtlRegistry.survey() },
    );

    return {
      success: true,
      message: SURVEY_MESSAGE.FETCH_SUCCESS,
      data: survey,
    };
  }

  async update(userId: string, payload: UpdateSurveyProfileDto) {
    const surveyPatch = this.pickSurveyFields(payload);
    let survey = await this.surveyRepository.findOne({ where: { userId } });

    if (!survey) {
      const user = await this.userRepository.findOne({ where: { id: userId } });
      if (!user) {
        throw new BadRequestException('User not found');
      }
      survey = this.surveyRepository.create({ userId, ...surveyPatch } as Survey);
      survey = await this.surveyRepository.save(survey);
    } else {
      Object.assign(survey, surveyPatch);
      survey = await this.surveyRepository.save(survey);
    }

    const targetUserId = userId;
    const profilePatch = this.pickProfileFields(payload);
    let profile: Profile | null = null;
    if (Object.keys(profilePatch).length > 0) {
      profile = await this.profileRepository.findOne({ where: { userId: targetUserId } });
      if (!profile) {
        const missing: string[] = [];
        if (payload.nativeLanguage === undefined) missing.push('nativeLanguage');
        if (payload.age === undefined) missing.push('age');
        if (payload.gender === undefined) missing.push('gender');
        if (payload.name === undefined) missing.push('name');
        if (payload.level === undefined) missing.push('level');
        if (payload.countryCode === undefined) missing.push('countryCode');
        if (missing.length > 0) {
          throw new BadRequestException(`Missing profile fields: ${missing.join(', ')}`);
        }
        profile = this.profileRepository.create({
          userId: targetUserId,
          ...profilePatch,
        } as Profile);
        profile = await this.profileRepository.save(profile);
      } else {
        Object.assign(profile, profilePatch);
        if (payload.level !== undefined && !profile.currentLevel) {
          profile.currentLevel = payload.level;
        }
        profile = await this.profileRepository.save(profile);
      }
      await this.cacheInvalidation.invalidateProfile(profile.id, targetUserId);
    }

    await this.cacheInvalidation.invalidateSurvey(survey.id, targetUserId);

    // Create default folders if they don't exist
    await this.folderService.createDefaultFolders(targetUserId);

    const combined = await this.userService.getCombinedProfileSurveyByUser(targetUserId);

    return {
      success: true,
      message: SURVEY_MESSAGE.UPDATE_SUCCESS,
      data: combined,
    };
  }

  async updateByUserId(userId: string, payload: UpdateSurveyDto) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new BadRequestException('User not found');
    }

    let survey = await this.surveyRepository.findOne({ where: { userId } });
    if (!survey) {
      survey = this.surveyRepository.create({ userId } as Survey);
    }

    Object.assign(survey, payload);
    const data = await this.surveyRepository.save(survey);

    await this.cacheInvalidation.invalidateSurvey(data.id, userId);

    return {
      success: true,
      message: SURVEY_MESSAGE.UPDATE_SUCCESS,
      data,
    };
  }

  async remove(id: string) {
    const survey = await this.surveyRepository.findOne({ where: { id } });
    if (!survey) {
      throw new NotFoundException(SURVEY_MESSAGE.NOT_FOUND);
    }

    await this.surveyRepository.softRemove(survey);

    await this.cacheInvalidation.invalidateSurvey(survey.id, survey.userId);

    return {
      success: true,
      message: SURVEY_MESSAGE.DELETE_SUCCESS,
      data: { id },
    };
  }

  private pickSurveyFields(payload: UpdateSurveyProfileDto) {
    return {
      ...(payload.achievement !== undefined ? { achievement: payload.achievement } : {}),
      ...(payload.progress !== undefined ? { progress: payload.progress } : {}),
      ...(payload.challenges !== undefined ? { challenges: payload.challenges } : {}),
      ...(payload.hobbies !== undefined ? { hobbies: payload.hobbies } : {}),
      ...(payload.practiceDaily !== undefined ? { practiceDaily: payload.practiceDaily } : {}),
      ...(payload.timePractice !== undefined ? { timePractice: payload.timePractice } : {}),
    };
  }

  private pickProfileFields(payload: UpdateSurveyProfileDto) {
    return {
      ...(payload.nativeLanguage !== undefined ? { nativeLanguage: payload.nativeLanguage } : {}),
      ...(payload.nativeLanguageCode !== undefined
        ? { nativeLanguageCode: payload.nativeLanguageCode }
        : {}),
      ...(payload.age !== undefined ? { age: payload.age } : {}),
      ...(payload.gender !== undefined ? { gender: payload.gender } : {}),
      ...(payload.name !== undefined ? { name: payload.name } : {}),
      ...(payload.level !== undefined ? { level: payload.level } : {}),
      ...(payload.countryCode !== undefined ? { countryCode: payload.countryCode } : {}),
    };
  }

  async createPlan(userId: string) {
    const survey = await this.findByUserId(userId);
    const profile = await this.userService.findSelectedCharacter(userId);
    const user = await this.userService.findProfile(userId);
    const totalLessons = await this.learningService.findLessonByLevel(user.data.level);
    const texts = await this.settingsPlanService.handlePlan({
      countryCode: user.data.countryCode || '',
      tutorName: profile.data.selectedCharacter.name || '',
      survey: {
        achievement: survey.data.achievement,
        timePractice: survey.data.timePractice,
        progress: survey.data.progress,
      },
      profile: {
        name: user.data.name,
        level: user.data.level,
      },
    });

    return {
      ...survey,
      ...user.data,
      totalLessons,
      texts,
    };
  }
}
