import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';
import { Level } from 'src/common/enums/level.enum';
import { Repository } from 'typeorm';
import { Profile } from '@modules/profile/entities/profile.entity';

@Injectable()
export class ProfileLevelService {
  constructor(
    @InjectRepository(Profile)
    private readonly profileRepository: Repository<Profile>,
    private readonly cacheInvalidation: CacheInvalidationService,
  ) {}

  async updateProfileLevelIfNeeded(userId: string | undefined, level?: Level) {
    if (!userId || !level) {
      return { levelChanged: false, currentLevel: undefined, previousLevel: undefined };
    }

    const profile = await this.profileRepository.findOne({ where: { userId } });
    if (!profile) {
      return { levelChanged: false, currentLevel: undefined, previousLevel: undefined };
    }

    const previousLevel = profile.level;
    const previousCurrentLevel = profile.currentLevel ?? profile.level;
    let changed = false;

    if (profile.currentLevel !== level) {
      profile.currentLevel = level;
      changed = true;
    }

    if (changed) {
      const data = await this.profileRepository.save(profile);
      await this.cacheInvalidation.invalidateProfile(data.id, userId);
      await this.cacheInvalidation.invalidateUserAggregates(userId);
    }

    return {
      levelChanged: previousCurrentLevel !== profile.currentLevel,
      currentLevel: profile.currentLevel ?? profile.level,
      previousLevel,
    };
  }
}
