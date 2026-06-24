import { Character } from '@modules/character/entities/character.entity';
import { OpenAIService } from '@modules/openai/services/openai.service';
import { User } from '@modules/user/entities/user.entity';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';
import { PaymentStatus } from 'src/common/enums/payment-status.enum';
import { CacheKeyRegistry } from 'src/common/cache/cache-key.registry';
import { CacheTtlRegistry } from 'src/common/cache/cache-ttl.registry';
import { CacheService } from 'src/common/cache/cache.service';
import { DataSource, Repository } from 'typeorm';
import {
  CreateCustomRoleplayDto,
  QueryCustomRoleplayDto,
  UpdateCustomRoleplayDto,
} from '../dto/custom-roleplay.dto';
import { Roleplay, TypeRoleplayLearning } from '../entities/roleplay.entity';
import { RoleplayTask } from '../entities/task-roleplay.entity';
import { HistoryService } from './history-roleplay-livekit.service';
import { CharacterService } from '@modules/character/services/character.service';
import { OnEvent } from '@nestjs/event-emitter';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { CoinService, COIN_COMPLETION_ENSURE_EVENT } from '@modules/coin/services/coin.service';
import { CoinTransactionSource } from '@modules/coin/entities/coin-transaction.entity';

type GptTask = { title: string; content: string; example: string };
type GptResult = { icon: string; tasks: GptTask[] };

@Injectable()
export class CustomRoleplayService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly openaiService: OpenAIService,
    private readonly cacheService: CacheService,
    private readonly cacheInvalidation: CacheInvalidationService,
    private historyService: HistoryService,
    private readonly characterService: CharacterService,
    private readonly coinService: CoinService,
    private readonly logger: WinstonLoggerService,
    @InjectRepository(Roleplay) private readonly roleplayRepo: Repository<Roleplay>,
    @InjectRepository(RoleplayTask) private readonly taskRepo: Repository<RoleplayTask>,
    @InjectRepository(Character) private readonly characterRepo: Repository<Character>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
  ) {}

  /**
   * 2026-06-24 — Grant-on-demand coin cho MY ROLEPLAY (custom roleplay). Bug: fix grant-on-demand
   * 2026-06-23 chỉ phủ CATALOG (`role-play-livekit.getAllDataRoleplay` = `getOrSetAllRoleplaysByCatIds`);
   * custom (isCustom=true, categoryId NULL) KHÔNG nằm trong catalog list → hoàn thành đủ 3 task
   * (history cs=true) nhưng coin KHÔNG bao giờ grant → "không hiển thị nhận coin". Listener THỨ 2 cho
   * cùng `COIN_COMPLETION_ENSURE_EVENT` (reward-status path) + grant ở `listCustom` (choke-point list).
   */
  @OnEvent(COIN_COMPLETION_ENSURE_EVENT)
  async ensureCustomRoleplayGrantsOnDemand(payload: { userId: string }): Promise<void> {
    const userId = payload?.userId;
    if (!userId) return;
    try {
      await this.grantCustomRoleplayCompletionCoins(userId);
    } catch {
      // best-effort — grant on-demand KHÔNG chặn reward-status
    }
  }

  /**
   * Grant STANDALONE_ROLEPLAY_COMPLETED (+30) cho MỌI custom roleplay user ĐÃ TỪNG hoàn thành.
   * "Ever completed" lấy từ FULL history (không dedup) để RESTART (row mới cs=false) không che
   * row đã xong. Tự-query (cho listener — reward-status không đi qua listCustom).
   */
  async grantCustomRoleplayCompletionCoins(userId: string): Promise<void> {
    if (!userId) return;
    const customRoleplays = await this.roleplayRepo.find({
      where: { userId, isCustom: true },
      select: ['id'],
    });
    const roleplayIds = customRoleplays.map((rp) => rp.id);
    if (!roleplayIds.length) return;

    const histories = await this.historyService.getHistoryManyIds(userId, roleplayIds);
    const completedRoleplayIds = new Set<number>();
    const attemptByRoleplayId = new Map<number, number>();
    for (const h of histories) {
      if (h.completionStatus === true) {
        completedRoleplayIds.add(h.roleplayId);
        // MAX attempt (reset bump) → grant attempt cao nhất, khớp reward-status.
        attemptByRoleplayId.set(
          h.roleplayId,
          Math.max(attemptByRoleplayId.get(h.roleplayId) ?? 0, h.attempt ?? 1),
        );
      }
    }
    await this.grantStandaloneCoins(userId, completedRoleplayIds, attemptByRoleplayId);
  }

  /**
   * Inner grant loop — custom roleplay LUÔN typeLearning != LEARNING → STANDALONE (+30).
   * Key idempotent `complete_roleplay:${userId}:${roleplayId}:a${attempt}` (cùng key/source bottom-bar
   * → exactly-once xuyên mọi đường vào). Best-effort: lỗi grant KHÔNG được chặn read path.
   */
  private async grantStandaloneCoins(
    userId: string,
    completedRoleplayIds: Set<number>,
    attemptByRoleplayId: Map<number, number>,
  ): Promise<void> {
    if (!userId || completedRoleplayIds.size === 0) return;
    try {
      for (const roleplayId of completedRoleplayIds) {
        const attempt = attemptByRoleplayId.get(roleplayId) ?? 1;
        await this.coinService.applyBySourceOnce(
          userId,
          CoinTransactionSource.STANDALONE_ROLEPLAY_COMPLETED,
          `complete_roleplay:${userId}:${roleplayId}:a${attempt}`,
        );
      }
    } catch (err) {
      this.logger?.error?.(
        `[CustomRoleplayCoin] grant failed user=${userId}: ${(err as Error)?.message ?? err}`,
        (err as Error)?.stack ?? '',
      );
    }
  }

  private buildPrompt(params: {
    scenario: string;
    roleLearner: string;
    roleAI: string;
    description: string;
    character: Character;
  }): string {
    const { scenario, roleLearner, roleAI, description, character } = params;
    return `You are an assistant that creates roleplay tasks for English speaking practice.
Return ONLY valid JSON with this schema:
{
  "icon": "UNICODE_ICON",
  "tasks": [
    {"title": "Title 1", "content": "Instruction 1", "example": "Example sentence 1"},
    {"title": "Title 2", "content": "Instruction 2", "example": "Example sentence 2"},
    {"title": "Title 3", "content": "Instruction 3", "example": "Example sentence 3"}
  ]
}

Requirements:
- Exactly 3 tasks
- Tasks are short under 15 words, practical, and spoken-roleplay friendly
- example: ONE short, natural English sentence the learner could actually SAY
  to accomplish that task (a model answer). Required for every task.
- Icon must be a single Unicode emoji suitable for mobile

Scenario: ${scenario}
Role of Learner: ${roleLearner}
Role of AI: ${roleAI}
Description: ${description}
Character name: ${character.name}
Character personality: ${(character.personality ?? []).join(', ')}`;
  }

  private parseGptResult(raw: string): GptResult {
    let parsed: GptResult | null = null;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      throw new BadRequestException('Invalid GPT response format');
    }
    if (!parsed || !Array.isArray(parsed.tasks)) {
      throw new BadRequestException('GPT response missing tasks');
    }
    if (parsed.tasks.length !== 3) {
      throw new BadRequestException('GPT must return exactly 3 tasks');
    }
    const icon = String(parsed.icon ?? '').trim();
    if (!icon) {
      throw new BadRequestException('GPT response missing icon');
    }
    if (/[a-z0-9]/i.test(icon)) {
      throw new BadRequestException('Icon must be a Unicode emoji');
    }
    const tasks = parsed.tasks.map((t) => ({
      title: String(t?.title ?? '').trim(),
      content: String(t?.content ?? '').trim(),
      // Bug 2026-06-05 (My RolePlay "Ví dụ" empty): persist the model-answer
      // example per task. Do NOT hard-fail if the model omits it (degrade to '')
      // so creation never breaks; the FE just shows no example for that task.
      example: String(t?.example ?? '').trim(),
    }));
    if (tasks.some((t) => !t.title || !t.content)) {
      throw new BadRequestException('GPT tasks must have title and content');
    }
    return { icon, tasks };
  }

  private async generateTasksAndIcon(params: {
    scenario: string;
    roleLearner: string;
    roleAI: string;
    description: string;
    character: Character;
  }): Promise<GptResult> {
    const prompt = this.buildPrompt(params);
    const raw = await this.openaiService.callPrompt(prompt, {
      temperature: 0.3,
      response_format: { type: 'json_object' },
    });
    return this.parseGptResult(raw);
  }

  async createCustom(dto: CreateCustomRoleplayDto) {
    const user = await this.userRepo.findOne({ where: { id: dto.userId } });
    if (!user) throw new BadRequestException('User not found');

    if (user.paymentStatus === PaymentStatus.FREE) {
      const totalCustomRoleplays = await this.roleplayRepo.count({
        where: {
          userId: dto.userId,
          isCustom: true,
          typeLearning: TypeRoleplayLearning.CUSTOM,
        },
      });

      if (totalCustomRoleplays >= 3) {
        throw new BadRequestException('Free users can only create up to 3 custom roleplays');
      }
    }

    const character = await this.characterRepo.findOne({ where: { id: dto.characterId } });
    if (!character) throw new BadRequestException('Character not found');

    const generated = await this.generateTasksAndIcon({
      scenario: dto.scenario.trim(),
      roleLearner: dto.roleLearner.trim(),
      roleAI: dto.roleAI.trim(),
      description: dto.description.trim(),
      character,
    });

    const result = await this.dataSource.transaction(async (manager) => {
      const rp = manager.getRepository(Roleplay).create({
        name: dto.scenario.trim(),
        scenario: dto.scenario.trim(),
        description: dto.description.trim(),
        roleLearner: dto.roleLearner.trim(),
        roleAI: dto.roleAI.trim(),
        userId: dto.userId,
        characterId: dto.characterId,
        icon: generated.icon,
        isCustom: true,
        typeLearning: TypeRoleplayLearning.CUSTOM,
        isPremium: false,
        categoryId: null,
        levelId: null,
      });
      const saved = await manager.getRepository(Roleplay).save(rp);
      const tasks = generated.tasks.map((t, idx) =>
        manager.getRepository(RoleplayTask).create({
          roleplayId: saved.id,
          taskOrder: idx + 1,
          title: t.title,
          content: t.content,
          example: t.example ?? '', // Bug 2026-06-05: persist task example
        }),
      );
      if (tasks.length) {
        await manager.getRepository(RoleplayTask).save(tasks);
      }

      return { roleplay: saved, tasks };
    });

    await this.cacheInvalidation.invalidateRoleplayCustom(dto.userId, result.roleplay.id);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { name, id, ...characterInfo } = character;
    return {
      ...result.roleplay,
      ...characterInfo,
      tasks: result.tasks,
    };
  }

  async listCustom(query: QueryCustomRoleplayDto) {
    const cacheKey = CacheKeyRegistry.roleplayCustomList(query);

    const roleplays = await this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.roleplayCustomList(),
      async () => {
        const qb = this.roleplayRepo
          .createQueryBuilder('rp')
          .leftJoinAndSelect('rp.tasks', 'tasks')
          .where('rp.isCustom = true')
          .andWhere('rp.userId = :userId', { userId: query.userId });

        if (query.search) {
          qb.andWhere('(rp.name ILIKE :search OR rp.scenario ILIKE :search)', {
            search: `%${query.search}%`,
          });
        }

        qb.orderBy('rp.updatedAt', 'DESC').addOrderBy('tasks.taskOrder', 'ASC');

        return qb.getMany();
      },
    );

    if (!roleplays.length) return [];

    const roleplayIds = roleplays.map((rp) => rp.id);

    // Fetch characters
    const characterMap = new Map<number, Character>();
    await Promise.all(
      roleplays
        .filter((rp) => rp.characterId)
        .map(async (rp) => {
          const character = await this.characterService.findOne(rp.characterId);
          characterMap.set(rp.id, character.data);
        }),
    );

    // Fetch progress/history (always realtime)
    const completionMap = new Map<number, boolean | null>();
    const completionPercentageMap = new Map<number, number | null>();
    const completedTaskOrdersMap = new Map<number, Set<number>>();

    if (query.userId && roleplayIds.length) {
      const histories = await this.historyService.getHistoryManyIds(query.userId, roleplayIds);

      // "Ever completed" set (FULL history, không dedup) + attempt → grant-on-demand coin
      // cho My RolePlay đã hoàn thành (Bug 2026-06-24: trước đây listCustom ĐỌC completion
      // nhưng KHÔNG grant → custom roleplay xong 3 task không được +30).
      const completedRoleplayIds = new Set<number>();
      const attemptByRoleplayId = new Map<number, number>();

      // Bug 2026-06-11: HIGH-WATER-MARK. histories newest-first; sau khi hoàn
      // thành, vào lại tạo row in-progress mới (0%) là NEWEST → "first-wins" cũ
      // che mất row đã completed → Home hiện 0% dù đã xong. Fix: roleplay đã TỪNG
      // hoàn thành giữ completed + % cao nhất, không để re-attempt mới che.
      for (const h of histories) {
        const isCompleted = h.completionStatus === true;
        if (isCompleted) {
          completedRoleplayIds.add(h.roleplayId);
          // MAX attempt (reset bump) → grant attempt cao nhất, khớp reward-status.
          attemptByRoleplayId.set(
            h.roleplayId,
            Math.max(attemptByRoleplayId.get(h.roleplayId) ?? 0, h.attempt ?? 1),
          );
        }
        const curPct = completionPercentageMap.get(h.roleplayId) ?? -1;
        const curCompleted = completionMap.get(h.roleplayId) === true;
        const overrides =
          !completionMap.has(h.roleplayId) ||
          (isCompleted && (!curCompleted || (h.completionPercentage ?? 0) > curPct));
        if (overrides) {
          completionMap.set(h.roleplayId, h.completionStatus ?? null);
          completionPercentageMap.set(h.roleplayId, h.completionPercentage ?? null);
          completedTaskOrdersMap.set(h.roleplayId, new Set(h.tasks ?? []));
        }
      }

      // Grant +30 cho My RolePlay đã hoàn thành (idempotent, best-effort) — mirror
      // role-play-livekit.getAllDataRoleplay grant cho catalog standalone.
      await this.grantStandaloneCoins(query.userId, completedRoleplayIds, attemptByRoleplayId);
    }

    return roleplays.map((rp) => {
      const character = characterMap.get(rp.id) ?? null;
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { name, id, ...characterInfo } = character ?? {};
      return {
        id: rp.id,
        name: rp.name,
        scenario: rp.scenario,
        description: rp.description,
        levelId: rp.levelId,
        scenarioTag: rp.scenarioTag,
        isPremium: rp.isPremium,
        typeLearning: rp.typeLearning,
        roleLearner: rp.roleLearner,
        roleAI: rp.roleAI,
        userId: rp.userId,
        characterId: rp.characterId,
        icon: rp.icon,
        isCustom: rp.isCustom,
        createdAt: rp.createdAt,
        updatedAt: rp.updatedAt,
        // Progress (realtime)
        completionStatus: completionMap.get(rp.id) ?? null,
        completionPercentage: completionPercentageMap.get(rp.id) ?? 0,
        tasks: (rp.tasks ?? []).map((task) => ({
          id: task.id,
          taskOrder: task.taskOrder,
          title: task.title,
          content: task.content,
          example: task.example ?? '', // Bug 2026-06-05: coalesce legacy NULL → ''
          roleplayId: task.roleplayId,
          createdAt: task.createdAt,
          updatedAt: task.updatedAt,
          statusTask: completedTaskOrdersMap.get(rp.id)?.has(task.taskOrder) ?? false,
        })),
        // Character info tách riêng, không spread lẫn vào roleplay
        ...characterInfo,
      };
    });
  }
  async getCustomDetail(id: number, userId: string) {
    const cacheKey = CacheKeyRegistry.roleplayCustomDetail(id);
    return this.cacheService.remember(
      cacheKey,
      CacheTtlRegistry.roleplayCustomDetail(),
      async () => {
        const rp = await this.roleplayRepo.findOne({
          where: { id, userId, isCustom: true },
          relations: ['tasks'],
        });
        if (!rp) throw new NotFoundException('Custom roleplay not found');
        // Bug 2026-06-05: coalesce legacy NULL task.example → '' so the FE's
        // "Ví dụ" box shows empty instead of a perpetual loading skeleton.
        // (New custom roleplays now persist a real example at create/update.)
        for (const t of rp.tasks ?? []) {
          if (t.example == null) t.example = '';
        }
        return rp;
      },
    );
  }

  async updateCustom(id: number, userId: string, dto: UpdateCustomRoleplayDto) {
    const rp = await this.roleplayRepo.findOne({
      where: { id, userId, isCustom: true },
      relations: ['tasks'],
    });
    if (!rp) throw new NotFoundException('Custom roleplay not found');

    let regenerate = false;
    if (dto.scenario !== undefined && dto.scenario.trim() !== rp.scenario) {
      rp.scenario = dto.scenario.trim();
      rp.name = dto.scenario.trim();
      regenerate = true;
    }
    if (dto.roleLearner !== undefined && dto.roleLearner.trim() !== rp.roleLearner) {
      rp.roleLearner = dto.roleLearner.trim();
      regenerate = true;
    }
    if (dto.roleAI !== undefined && dto.roleAI.trim() !== rp.roleAI) {
      rp.roleAI = dto.roleAI.trim();
      regenerate = true;
    }
    if (dto.description !== undefined && dto.description.trim() !== rp.description) {
      rp.description = dto.description.trim();
      regenerate = true;
    }
    if (dto.characterId !== undefined && dto.characterId !== rp.characterId) {
      const character = await this.characterRepo.findOne({ where: { id: dto.characterId } });
      if (!character) throw new BadRequestException('Character not found');
      rp.characterId = dto.characterId;
      regenerate = true;
    }

    let newTasks: RoleplayTask[] = rp.tasks ?? [];

    if (regenerate) {
      const character = await this.characterRepo.findOne({ where: { id: rp.characterId } });
      if (!character) throw new BadRequestException('Character not found');
      const generated = await this.generateTasksAndIcon({
        scenario: rp.scenario,
        roleLearner: rp.roleLearner,
        roleAI: rp.roleAI,
        description: rp.description,
        character,
      });
      rp.icon = generated.icon;

      await this.dataSource.transaction(async (manager) => {
        await manager.getRepository(RoleplayTask).delete({ roleplayId: rp.id });
        newTasks = generated.tasks.map((t, idx) =>
          manager.getRepository(RoleplayTask).create({
            roleplayId: rp.id,
            taskOrder: idx + 1,
            title: t.title,
            content: t.content,
            example: t.example ?? '', // Bug 2026-06-05: persist task example
          }),
        );
        if (newTasks.length) {
          await manager.getRepository(RoleplayTask).save(newTasks);
        }
        await manager.getRepository(Roleplay).save(rp);
      });
    } else {
      await this.roleplayRepo.save(rp);
    }

    await this.cacheInvalidation.invalidateRoleplayCustom(userId, rp.id);
    return { ...rp, tasks: newTasks };
  }

  async deleteCustom(id: number, userId: string) {
    const rp = await this.roleplayRepo.findOne({ where: { id, userId, isCustom: true } });
    if (!rp) throw new NotFoundException('Custom roleplay not found');

    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(RoleplayTask).delete({ roleplayId: rp.id });
      await manager.getRepository(Roleplay).delete({ id: rp.id });
    });

    await this.cacheInvalidation.invalidateRoleplayCustom(userId, rp.id);
    return { id };
  }
}
