import { Injectable } from '@nestjs/common';
import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';
import { CharacterSpeed } from 'src/common/enums/character-speed.enum';
import { CharacterStatus } from 'src/common/enums/character-status.enum';
import { CharacterUnlockType } from 'src/common/enums/character-unlock-type.enum';
import { FeedbackStyle } from 'src/common/enums/feedback-style.enum';
import { Gender } from 'src/common/enums/gender.enum';
import { ResponseLanguage } from 'src/common/enums/response-language.enum';
import { ResponseLength } from 'src/common/enums/response-length.enum';
import { ResponseMode } from 'src/common/enums/response-mode.enum';
import {
  convertCsvToCharacterJson,
  IDataCharacter,
} from '@share/utils/export-json-charactor.utils';
import * as path from 'path';
import { DataSource } from 'typeorm';
import { Roleplay } from '../../role-play-livekit/entities/roleplay.entity';
import { User } from '../../user/entities/user.entity';
import { ImportCharacterCsvDto, ImportCharacterJsonDto } from '../dtos/seed-character.dto';
import { Character } from '../entities/character.entity';
import { UserCharacterOwnership } from '../entities/user-character-ownership.entity';

@Injectable()
export class SeedCharacterService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly cacheInvalidation: CacheInvalidationService,
  ) {}

  async importFromJson(payload: ImportCharacterJsonDto) {
    const items = payload.items ?? [];
    const affectedUserIds = new Set<string>();

    const result = await this.dataSource.transaction(async (manager) => {
      const characterRepo = manager.getRepository(Character);

      const usersWithSelectedCharacter = await manager
        .getRepository(User)
        .createQueryBuilder('user')
        .select('user.id', 'id')
        .where('user.selected_character_id IS NOT NULL')
        .getRawMany<{ id: string }>();
      usersWithSelectedCharacter.forEach((user) => affectedUserIds.add(user.id));

      const ownershipUsers = await manager
        .getRepository(UserCharacterOwnership)
        .createQueryBuilder('ownership')
        .select('ownership.userId', 'userId')
        .distinct(true)
        .getRawMany<{ userId: string }>();
      ownershipUsers.forEach((ownership) => affectedUserIds.add(ownership.userId));

      const selectedCharactersResult = await manager
        .createQueryBuilder()
        .update(User)
        .set({ selectedCharacterId: null })
        .where('selected_character_id IS NOT NULL')
        .execute();

      const roleplayResult = await manager
        .createQueryBuilder()
        .update(Roleplay)
        .set({ characterId: null })
        .where('"characterId" IS NOT NULL')
        .execute();

      const ownershipResult = await manager
        .createQueryBuilder()
        .delete()
        .from(UserCharacterOwnership)
        .execute();

      const characterResult = await manager.createQueryBuilder().delete().from(Character).execute();

      const characters = items
        .map((item) => this.buildCharacter(item))
        .filter((character): character is Character => Boolean(character));

      const saved = characters.length > 0 ? await characterRepo.save(characters) : [];

      return {
        removedSelectedCharacterCount: selectedCharactersResult.affected ?? 0,
        removedRoleplayCharacterCount: roleplayResult.affected ?? 0,
        removedOwnershipCount: ownershipResult.affected ?? 0,
        removedCharacterCount: characterResult.affected ?? 0,
        insertedCharacterCount: saved.length,
      };
    });

    await this.cacheInvalidation.invalidateCharacterCatalog();
    await Promise.all(
      [...affectedUserIds].map((userId) => this.cacheInvalidation.invalidateUserAggregates(userId)),
    );

    return result;
  }

  async importFromCsv(payload: ImportCharacterCsvDto = {}) {
    const filePath =
      payload.filePath && payload.filePath.trim().length > 0
        ? payload.filePath.trim()
        : 'data/Copy of LearnPro_Voice_Tutor_V1.0 - Sheet1 (1).csv';
    const absolute = path.isAbsolute(filePath) ? filePath : path.resolve(process.cwd(), filePath);

    const items = convertCsvToCharacterJson(absolute);
    return this.importFromJson({ items });
  }

  private buildCharacter(item: IDataCharacter): Character | null {
    const src = item.character ?? {};
    const name = src.name?.trim() === 'noal' ? 'noah' : src.name?.trim();

    //https://ai-learn.proxglobal.co/images/avatar_tutor//avatar_jay.png
    //https://ai-learn.proxglobal.co/images/picture_tutor/picture_lily.png
    //Images Thumbnail: https://ai-learn.proxglobal.co/images/thumbnail_tutor/thumbnail_milo.png

    //https://ai-learn.proxglobal.co/media/video_tutor_intro/video_lily.mp4
    //https://ai-learn.proxglobal.co/media/voices/Kira.mp3

    //https://ai-learn.proxglobal.co/media/voices/video_learn_ngang_lina.mp4

    // https://ai-learn.proxglobal.co/media/voices/video_learn_dọc_lina.mp4
    //https://ai-learn.proxglobal.co/media/tutor/thumb_video/image_learn_doc_lina.png
    //https://ai-learn.proxglobal.co/media/tutor/thumb_video/image_learn_ngang_lina.png
    if (!name) {
      return null;
    }

    return {
      name,
      personality: src.personality ?? [],
      speed: src.speed ?? CharacterSpeed.NORMAL,
      avatar: `https://ai-learn.proxglobal.co/images/avatar_tutor//avatar_${name.toLowerCase().replace(/\s+/g, '_')}.png`,
      avatarBackground: `https://ai-learn.proxglobal.co/images/thumbnail_tutor/thumbnail_${name.toLowerCase().replace(/\s+/g, '_')}.png`,
      picture: `https://ai-learn.proxglobal.co/images/picture_tutor/picture_${name.toLowerCase().replace(/\s+/g, '_')}.png`,
      countryCode: src.countryCode ?? '',
      gender: src.gender ?? Gender.UNSPECIFIED,
      status: src.status ?? CharacterStatus.ACTIVE,
      isActive: (src.status ?? CharacterStatus.ACTIVE) === CharacterStatus.ACTIVE,
      price: src.price ?? '0',
      timeSilientLearn: src.timeSilientLearn,
      timeVoiceLearn: src.timeVoiceLearn,
      thumbnailVideoVert: `https://ai-learn.proxglobal.co/media/tutor/thumb_video/image_learn_doc_${name.toLowerCase().replace(/\s+/g, '_')}.png`,
      thumbnailVideoHor: `https://ai-learn.proxglobal.co/media/tutor/thumb_video/image_learn_ngang_${name.toLowerCase().replace(/\s+/g, '_')}.png`,
      picturehome: `https://ai-learn.proxglobal.co/media/tutor/home_picture/${name.toLowerCase().replace(/\s+/g, '_')}_picturehome.png`,
      backgroundHome: `https://ai-learn.proxglobal.co/media/tutor/home_picture/${name.toLowerCase().replace(/\s+/g, '_')}_backgroudhome.png`,
      videoUrl: `https://ai-learn.proxglobal.co/media/video_tutor_intro/video_${name.toLowerCase().replace(/\s+/g, '_')}.mp4`,
      videoVertListenUrl: `https://ai-learn.proxglobal.co/media/voices/video_learn_dọc_${name.toLowerCase().replace(/\s+/g, '_')}.mp4`,
      videoVertSpeakUrl: `https://ai-learn.proxglobal.co/media/voices/video_learn_dọc_${name.toLowerCase().replace(/\s+/g, '_')}.mp4`,
      videoHeriListenUrl: `https://ai-learn.proxglobal.co/media/voices/video_learn_ngang_${name.toLowerCase().replace(/\s+/g, '_')}.mp4`,
      videoHeriSpeakUrl: `https://ai-learn.proxglobal.co/media/voices/video_learn_ngang_${name.toLowerCase().replace(/\s+/g, '_')}.mp4`,
      voiceIntro: `https://ai-learn.proxglobal.co/media/voices/${name}.mp3`,
      introMessage: src.introMessage ?? '',
      responseLanguage: src.responseLanguage ?? ResponseLanguage.EN,
      responseMode: src.responseMode ?? ResponseMode.MIXED,
      feedbackStyle: src.feedbackStyle ?? FeedbackStyle.BALANCED,
      responseLength: src.responseLength ?? ResponseLength.MEDIUM,
      // Premium-trial (additive): default COIN/false; giá trị thật seed riêng
      // qua scripts/seed_premium_trial_tutors.sql theo data Tutor.
      unlockType: CharacterUnlockType.COIN,
      codeElevenlabVoice: null,
      trialFirstTime: false,
    };
  }
}
