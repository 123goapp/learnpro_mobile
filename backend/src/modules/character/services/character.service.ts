import {
  CoinTransaction,
  CoinTransactionSource,
  CoinTransactionType,
} from '@modules/coin/entities/coin-transaction.entity';
import { UserStreak } from '@modules/streak/entities/user-streak.entity';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { CacheInvalidationService } from '../../../common/cache/cache-invalidation.service';
import { CacheKeyRegistry } from '../../../common/cache/cache-key.registry';
import { CacheTtlRegistry } from '../../../common/cache/cache-ttl.registry';
import { CacheService } from '../../../common/cache/cache.service';
import { API_MESSAGE } from '../../../common/constants/api-message.constant';
import { buildPagination } from '../../../common/utils/pagination.util';
import { User } from '../../user/entities/user.entity';
import { UserService } from '../../user/services/user.service';
import { CHARACTER_MESSAGE } from '../const/character.const';
import { CreateCharacterDto } from '../dtos/create-character.dto';
import { PurchaseCharacterDto } from '../dtos/purchase-character.dto';
import { QueryCharacterDto } from '../dtos/query-character.dto';
import { SelectCharacterDto } from '../dtos/select-character.dto';
import { UpdateCharacterDto } from '../dtos/update-character.dto';
import { Character } from '../entities/character.entity';
import { UserCharacterOwnership } from '../entities/user-character-ownership.entity';
import { orderCharactersForSelection } from '../utils/character-sort.util';
import { Cron } from '@nestjs/schedule';

@Injectable()
export class CharacterService {
  private parseTimezone(timeZone?: string) {
    const normalized = (timeZone ?? 'GMT+7').replace(/\s+/g, '').toUpperCase();
    const match = normalized.match(/^GMT([+-])(\d{1,2})$/);
    if (!match) return 7 * 60;
    const sign = match[1] === '+' ? 1 : -1;
    const hours = Number(match[2]);
    if (!Number.isFinite(hours) || hours > 14) return 7 * 60;
    return sign * hours * 60;
  }

  private formatDateByTimezone(value?: Date | null, timeZone?: string) {
    if (!value) return null;
    const offsetMinutes = this.parseTimezone(timeZone);
    const shifted = new Date(value.getTime() + offsetMinutes * 60 * 1000);
    const year = shifted.getUTCFullYear();
    const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
    const day = String(shifted.getUTCDate()).padStart(2, '0');
    return `${year}/${month}/${day}`;
  }

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Character)
    private readonly characterRepository: Repository<Character>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(UserCharacterOwnership)
    private readonly ownershipRepository: Repository<UserCharacterOwnership>,
    private readonly cacheService: CacheService,
    private readonly cacheInvalidation: CacheInvalidationService,
    private readonly userService: UserService,
  ) {}

  async create(payload: CreateCharacterDto) {
    const character = this.characterRepository.create({
      ...payload,
      price: payload.price.toFixed(2),
    });
    const data = await this.characterRepository.save(character);

    await this.cacheInvalidation.invalidateCharacterCatalog();

    return {
      success: true,
      message: CHARACTER_MESSAGE.CREATE_SUCCESS,
      data,
    };
  }

  async findAll(query: QueryCharacterDto) {
    const qb = this.characterRepository.createQueryBuilder('character');

    if (query.name) {
      qb.andWhere('character.name ILIKE :name', { name: `%${query.name}%` });
    }

    if (query.status) {
      qb.andWhere('character.status = :status', { status: query.status });
    }

    if (query.countryCode) {
      qb.andWhere('character.countryCode = :countryCode', { countryCode: query.countryCode });
    }

    if (query.responseLanguage) {
      qb.andWhere('character.responseLanguage = :responseLanguage', {
        responseLanguage: query.responseLanguage,
      });
    }

    if (query.search) {
      qb.andWhere('character.name ILIKE :search', { search: `%${query.search}%` });
    }

    const allowedSort = ['price', 'createdAt', 'updatedAt', 'name'];
    if (!query.sortBy || !allowedSort.includes(query.sortBy)) {
      query.sortBy = 'createdAt';
    }

    const data = await buildPagination(qb, query);

    let unlockedIds = new Set<string>();
    if (query.userId) {
      const ownerships = await this.ownershipRepository.find({
        where: { userId: query.userId },
        select: ['characterId'],
      });
      unlockedIds = new Set(ownerships.map((ownership) => ownership.characterId));
    }

    const items = data.items.map((item) => ({
      ...item,
      price: Number(item.price),
      openDate: this.formatDateByTimezone(item.openDate, query.timeZone),
      createdAt: this.formatDateByTimezone(item.createdAt, query.timeZone),
      updatedAt: this.formatDateByTimezone(item.updatedAt, query.timeZone),
      isUnlocked: query.userId ? unlockedIds.has(item.id) : Number(item.price) === 0,
    }));

    return {
      success: true,
      message: API_MESSAGE.FETCH_SUCCESS,
      data: {
        // 2026-06-16 (user): màn đổi Character sắp xếp theo nhóm:
        // Free → Unlocked → Premium → Unlock-by-Coin → Chưa đến hạn Active.
        // (Catalog nhỏ + limit mặc định = MAX nên 1 trang chứa hết → sort in-memory đúng.)
        items: orderCharactersForSelection(items),
        meta: data.meta,
      },
    };
  }

  @Cron('0 * * * *', { timeZone: 'Asia/Ho_Chi_Minh' })
  async activateCharactersByOpenDate() {
    const result = await this.characterRepository
      .createQueryBuilder()
      .update(Character)
      .set({ isActive: true })
      .where('open_date IS NOT NULL')
      .andWhere(
        "(open_date AT TIME ZONE 'Asia/Ho_Chi_Minh') <= (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')",
      )
      .andWhere('is_active = :isActive', { isActive: false })
      .execute();

    if ((result.affected ?? 0) > 0) {
      await this.cacheInvalidation.invalidateCharacterCatalog();
    }
  }

  async findOne(id: string) {
    const cacheKey = CacheKeyRegistry.characterDetail(id);
    const character = await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const entity = await this.characterRepository.findOne({ where: { id } });
        if (!entity) {
          throw new NotFoundException(CHARACTER_MESSAGE.NOT_FOUND);
        }
        return entity;
      },
      { ttl: CacheTtlRegistry.characterDetail() },
    );

    return {
      success: true,
      message: CHARACTER_MESSAGE.FETCH_SUCCESS,
      data: character,
    };
  }

  async update(id: string, payload: UpdateCharacterDto) {
    const character = await this.characterRepository.findOne({ where: { id } });
    if (!character) {
      throw new NotFoundException(CHARACTER_MESSAGE.NOT_FOUND);
    }

    const nextPayload = {
      ...payload,
      ...(payload.price !== undefined ? { price: payload.price.toFixed(2) } : {}),
    };

    Object.assign(character, nextPayload);
    const data = await this.characterRepository.save(character);

    await this.cacheInvalidation.invalidateCharacterCatalog(id);

    return {
      success: true,
      message: CHARACTER_MESSAGE.UPDATE_SUCCESS,
      data,
    };
  }

  async remove(id: string) {
    const character = await this.characterRepository.findOne({ where: { id } });
    if (!character) {
      throw new NotFoundException(CHARACTER_MESSAGE.NOT_FOUND);
    }

    await this.characterRepository.softRemove(character);

    await this.cacheInvalidation.invalidateCharacterCatalog(id);

    return {
      success: true,
      message: CHARACTER_MESSAGE.DELETE_SUCCESS,
      data: { id },
    };
  }

  async purchase(characterId: string, payload: PurchaseCharacterDto) {
    const user = await this.userRepository.findOne({ where: { id: payload.userId } });
    if (!user) {
      throw new BadRequestException('User not found');
    }

    const character = await this.characterRepository.findOne({ where: { id: characterId } });
    if (!character) {
      throw new NotFoundException(CHARACTER_MESSAGE.NOT_FOUND);
    }

    const existing = await this.ownershipRepository.findOne({
      where: { userId: user.id, characterId: character.id },
    });

    if (existing) {
      if (!user.selectedCharacterId) {
        user.selectedCharacterId = character.id;
        await this.userRepository.save(user);
        await this.cacheInvalidation.invalidateUserAggregates(user.id);
      }
      const data = await this.userService.buildSelectedCharacterResponse(user.id);
      return { success: true, message: 'Character already owned', data };
    }

    const userBalance = Number(user.balance ?? 0);
    const price = Number(character.price ?? 0);
    if (userBalance < price) {
      throw new BadRequestException('Insufficient balance');
    }

    await this.dataSource.transaction(async (manager) => {
      const nextBalance = userBalance - price;
      await manager
        .createQueryBuilder()
        .update(User)
        .set({ balance: nextBalance.toFixed(2) })
        .where('id = :id', { id: user.id })
        .execute();

      // keep streak coin balance in sync if exists
      const streakRepo = manager.getRepository(UserStreak);
      const streak = await streakRepo.findOne({ where: { userId: user.id } });
      if (streak) {
        streak.coinBalance = nextBalance;
        await streakRepo.save(streak);
      }

      const ownership = manager.getRepository(UserCharacterOwnership).create({
        userId: user.id,
        characterId: character.id,
      });

      await manager.getRepository(UserCharacterOwnership).save(ownership);

      await manager.getRepository(CoinTransaction).save(
        manager.getRepository(CoinTransaction).create({
          userId: user.id,
          amount: -price,
          type: CoinTransactionType.DEBIT,
          source: CoinTransactionSource.SPEND_CHARACTER,
        }),
      );

      if (!user.selectedCharacterId) {
        await manager
          .createQueryBuilder()
          .update(User)
          .set({ selectedCharacterId: character.id })
          .where('id = :id', { id: user.id })
          .execute();
      }
    });

    await this.cacheInvalidation.invalidateUserAggregates(user.id);
    const data = await this.userService.buildSelectedCharacterResponse(user.id);

    return {
      success: true,
      message: 'Character purchased successfully',
      data,
    };
  }

  async select(characterId: string, payload: SelectCharacterDto) {
    const user = await this.userRepository.findOne({ where: { id: payload.userId } });
    if (!user) {
      throw new BadRequestException('User not found');
    }

    const character = await this.characterRepository.findOne({ where: { id: characterId } });
    if (!character) {
      throw new NotFoundException(CHARACTER_MESSAGE.NOT_FOUND);
    }

    const existing = await this.ownershipRepository.findOne({
      where: { userId: user.id, characterId: character.id },
    });

    if (!existing) {
      const price = Number(character.price ?? 0);
      await this.dataSource.transaction(async (manager) => {
        const ownedInTx = await manager.getRepository(UserCharacterOwnership).findOne({
          where: { userId: user.id, characterId: character.id },
        });
        if (ownedInTx) return;

        if (price === 0) {
          await manager.getRepository(UserCharacterOwnership).save(
            manager.getRepository(UserCharacterOwnership).create({
              userId: user.id,
              characterId: character.id,
            }),
          );
          return;
        }

        const lockedUser = await manager
          .getRepository(User)
          .createQueryBuilder('user')
          .setLock('pessimistic_write')
          .where('user.id = :id', { id: user.id })
          .getOne();

        if (!lockedUser) {
          throw new BadRequestException('User not found');
        }

        const currentBalance = Number(lockedUser.balance ?? 0);
        if (currentBalance < price) {
          throw new BadRequestException('Insufficient balance');
        }

        const nextBalance = currentBalance - price;
        await manager
          .createQueryBuilder()
          .update(User)
          .set({ balance: nextBalance.toFixed(2) })
          .where('id = :id', { id: user.id })
          .execute();

        const streakRepo = manager.getRepository(UserStreak);
        const streak = await streakRepo.findOne({ where: { userId: user.id } });
        if (streak) {
          streak.coinBalance = nextBalance;
          await streakRepo.save(streak);
        }

        await manager.getRepository(UserCharacterOwnership).save(
          manager.getRepository(UserCharacterOwnership).create({
            userId: user.id,
            characterId: character.id,
          }),
        );

        await manager.getRepository(CoinTransaction).save(
          manager.getRepository(CoinTransaction).create({
            userId: user.id,
            amount: -price,
            type: CoinTransactionType.DEBIT,
            source: CoinTransactionSource.SPEND_CHARACTER,
          }),
        );
      });
    }

    await this.userRepository.update({ id: user.id }, { selectedCharacterId: characterId });

    await this.cacheInvalidation.invalidateUserAggregates(user.id);
    const selected = await this.userService.buildSelectedCharacterResponse(user.id);

    return {
      success: true,
      message: 'Character selected successfully',
      data: selected,
    };
  }

  private async ensureCharacterOwnedOrAutoGrantIfFree(user: User, character: Character) {
    const existing = await this.ownershipRepository.findOne({
      where: { userId: user.id, characterId: character.id },
    });
    if (existing) {
      return existing;
    }

    const price = Number(character.price ?? 0);
    if (price === 0) {
      return this.ownershipRepository.save(
        this.ownershipRepository.create({
          userId: user.id,
          characterId: character.id,
        }),
      );
    }

    const userBalance = Number(user.balance ?? 0);
    if (userBalance < price) {
      throw new BadRequestException('Insufficient balance');
    }

    throw new BadRequestException('Character not owned by user');
  }
}
