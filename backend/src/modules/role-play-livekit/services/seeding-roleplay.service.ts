import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { CategoryRoleplay } from '@modules/role-play-livekit/entities/category-roleplay.entity';
import {
  Roleplay,
  TypeRoleplayLearning,
} from '@modules/role-play-livekit/entities/roleplay.entity';
import { RoleplayTask } from '@modules/role-play-livekit/entities/task-roleplay.entity';
import { convertCsvToRoleplayJson } from '@share/utils/export-json.roleplay.util';
@Injectable()
export class RoleplaySeederService {
  constructor(
    private readonly dataSource: DataSource,
    private logger: WinstonLoggerService,
  ) {}

  // // ─── Public entry point ───────────────────────────────────────────────────
  // async seedFromCsv(filePath: string): Promise<void> {
  //     this.logger.log('Parsing CSV...');

  //     this.logger.log('Clearing old data...');
  //     await this.clearAll();

  //     this.logger.log(`Inserting ${categories.length} categories...`);
  //     await this.insertAll(DataRoleplay);

  //     this.logger.log('Seed completed successfully.');
  // }

  // ─── Clear (leaf → root để không bị FK constraint) ───────────────────────
  async clearAll(): Promise<void> {
    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();

    try {
      await runner.query('TRUNCATE TABLE roleplay_task                RESTART IDENTITY CASCADE');
      await runner.query('TRUNCATE TABLE roleplay                     RESTART IDENTITY CASCADE');
      await runner.query('TRUNCATE TABLE category_roleplay            RESTART IDENTITY CASCADE');

      await runner.commitTransaction();
    } catch (err) {
      await runner.rollbackTransaction();
      throw err;
    } finally {
      await runner.release();
    }
  }

  async importFromJson() {
    const payload = await convertCsvToRoleplayJson(
      '/home/piincode/Desktop/ProxProject/learn-pro/data/Copy of room_cards_EN_final (2).xlsx - 🃏 Room Cards.csv',
    );
    const categories = payload ?? [];
    return this.dataSource.transaction(async (manager) => {
      // clear ROLEPLAY data
      const roleplayRepo = manager.getRepository(Roleplay);
      const taskRepo = manager.getRepository(RoleplayTask);
      const categoryRepo = manager.getRepository(CategoryRoleplay);

      const roleplayIds = (
        await roleplayRepo.find({
          where: { typeLearning: TypeRoleplayLearning.ROLEPLAY },
          select: ['id'],
        })
      ).map((r) => r.id);

      if (roleplayIds.length) {
        await taskRepo
          .createQueryBuilder()
          .delete()
          .where('roleplayId IN (:...ids)', { ids: roleplayIds })
          .execute();
        await roleplayRepo
          .createQueryBuilder()
          .delete()
          .where('id IN (:...ids)', { ids: roleplayIds })
          .execute();
      }

      const savedCategories = new Map<string, CategoryRoleplay>();
      for (const cat of categories) {
        const name = (cat as any).name ?? '';
        if (!name) continue;
        let existing = await categoryRepo.findOne({ where: { name } });
        if (!existing) {
          existing = await categoryRepo.save(
            categoryRepo.create({
              name,
              tag: (cat as any).tag ?? name,
              icon: (cat as any).icon ?? '',
            }),
          );
        }
        savedCategories.set(name, existing);
      }

      let count = 0;
      for (const cat of categories) {
        const catName = (cat as any).name ?? '';
        const savedCategory = savedCategories.get(catName);
        if (!savedCategory) continue;
        const roleplays = (cat as any).roleplays ?? [];

        for (const rp of roleplays) {
          const savedRoleplay = await roleplayRepo.save(
            roleplayRepo.create({
              name: rp.name ?? '',
              scenario: rp.scenario ?? '',
              description: rp.description ?? '',
              levelId: rp.levelId ?? null,
              categoryId: savedCategory.id,
              scenarioTag: rp.scenarioTag ?? '',
              subTheme: rp.subTheme ?? '',
              keyVocabularies: rp.keyVocabularies ?? [],
              isPremium: rp.isPremium ?? false,
              typeLearning: TypeRoleplayLearning.ROLEPLAY,
              roleAI: rp.roleAI ?? '',
              roleLearner: rp.roleLearner ?? 'default',
              characterId: '02328139-b4cc-4587-bdd8-d6bf01bbde42',
              isCustom: false,
            }),
          );

          const tasks = (rp.tasks ?? []).map((t, idx) =>
            taskRepo.create({
              roleplayId: savedRoleplay.id,
              taskOrder: t.taskOrder ?? idx + 1,
              title: t.title ?? `Task ${idx + 1}`,
              content: t.content ?? '',
              // Persist the per-task EXAMPLE parsed from the CSV ("Example (Task N)").
              // Previously dropped here, so the `example` column stayed NULL for every
              // standalone roleplay task and the FE task-detail "Ví dụ" spun forever.
              example: t.example ?? '',
            }),
          );
          if (tasks.length) {
            await taskRepo.save(tasks);
          }
          count += 1;
        }
      }

      return { count };
    });
  }

  // ─── Insert (root → leaf) ─────────────────────────────────────────────────
  // async insertAll(): Promise<void> {
  //   const categoryRepo = this.dataSource.getRepository(CategoryRoleplay);
  //   const roleplayRepo = this.dataSource.getRepository(Roleplay);
  //   const taskRepo = this.dataSource.getRepository(RoleplayTask);

  //   for (const catData of DataRoleplay) {
  //     // 1. Category
  //     const savedCategory = await categoryRepo.save(
  //       categoryRepo.create({ name: catData.name, tag: catData.tag }),
  //     );
  //     this.logger.debug(`  ✓ Category [${savedCategory.id}] ${savedCategory.name}`);

  //     for (const rpData of catData.roleplays ?? []) {
  //       // 2. Character (OneToOne — tạo trước, gán vào Roleplay)
  //       // const savedCharacter = await characterRepo.save(
  //       //   characterRepo.create({
  //       //     name: rpData.character?.name,
  //       //     age: rpData.character?.age,
  //       //   }),
  //       // );

  //       // // 3. Personalities (bulk)
  //       // if (rpData.character?.personalities?.length) {
  //       //   await personalityRepo.save(
  //       //     rpData.character.personalities.map((p: { trait: string; value: number | string }) =>
  //       //       personalityRepo.create({
  //       //         trait: String(p.trait),
  //       //         value: Number(p.value),
  //       //         character: savedCharacter,
  //       //       }),
  //       //     ),
  //       //   );
  //       // }

  //       // 2. Roleplay
  //       const savedRoleplay = await roleplayRepo.save(
  //         roleplayRepo.create({
  //           name: rpData.name,
  //           description: rpData.description,
  //           levelId: rpData.levelId,
  //           categoryId: savedCategory.id,
  //           scenarioTag: rpData.scenarioTag,
  //           isPremium: rpData.isPremium ?? false,
  //           typeLearning: TypeRoleplayLearning.ROLEPLAY,
  //           roleAI: rpData.roleAI ?? rpData.character?.name ?? '',
  //           roleLearner: rpData.roleLearner ?? rpData.character?.role ?? '',
  //         }),
  //       );

  //       for (const taskData of rpData.tasks ?? []) {
  //         // 5. Task
  //         await taskRepo.save(
  //           taskRepo.create({
  //             taskOrder: taskData.taskOrder,
  //             content: taskData.content,
  //             roleplay: savedRoleplay,
  //           }),
  //         );

  //         // for (const groupData of taskData.sentenceGroups ?? []) {
  //         //   // 6. Sentence Group
  //         //   const savedGroup = await groupRepo.save(
  //         //     groupRepo.create({
  //         //       heading: groupData.heading,
  //         //       groupOrder: groupData.groupOrder,
  //         //       task: savedTask,
  //         //     }),
  //         //   );

  //         //   // 7. Sentences (bulk)
  //         //   if (groupData.sentences?.length) {
  //         //     await sentenceRepo.save(
  //         //       groupData.sentences.map((s: { content: string; order: number }) =>
  //         //         sentenceRepo.create({
  //         //           content: s.content,
  //         //           order: s.order,
  //         //           group: savedGroup,
  //         //         }),
  //         //       ),
  //         //     );
  //         //   }
  //         // }
  //       }
  //     }
  //   }
  // }

  async seedMedia() {
    const roleplayRepo = this.dataSource.getRepository(Roleplay);
    const IMAGE_BASE_URL = 'https://ai-learn.proxglobal.co/images/roleplay/thumbnails';
    const VIDEO_BASE_URL = 'https://ai-learn.proxglobal.co/media/roleplay/videos';

    const roleplays = await roleplayRepo
      .createQueryBuilder('rp')
      .where('rp.typeLearning = :type', { type: TypeRoleplayLearning.ROLEPLAY })
      .select(['rp.id', 'rp.name', 'rp.scenarioTag', 'rp.categoryId'])
      .orderBy('rp.categoryId', 'ASC')
      .addOrderBy('rp.id', 'ASC')
      .getMany();

    await Promise.all(
      roleplays.map(({ id, name, scenarioTag }) => {
        const mediaName = this.toRoleplayMediaName(scenarioTag || name || String(id));
        const imageMediaName = this.toRoleplayImageMediaName(mediaName);
        const videoMediaName = this.toRoleplayVideoMediaName(mediaName);
        const thumbnailSuffix =
          imageMediaName === 'University_Seminar_Discussion' ? 'Thumbnail-1' : 'Thumbnail';

        const thumbnailUrl = `${IMAGE_BASE_URL}/${imageMediaName}_Img_${thumbnailSuffix}.png`;
        const avatarUrl = `${IMAGE_BASE_URL}/${imageMediaName}_Img_Avatar.png`;
        const horizontalImageUrl = `${IMAGE_BASE_URL}/${imageMediaName}_Img_Ngang.png`;
        const silentVideoUrl = this.getSilentVideoUrl(videoMediaName, VIDEO_BASE_URL);
        const speakVideoUrl = this.getSpeakVideoUrl(videoMediaName, VIDEO_BASE_URL);
        const horizontalVideoUrl = `${VIDEO_BASE_URL}/${videoMediaName}_Ngang.mp4`;
        const verticalVideoUrl = `${VIDEO_BASE_URL}/${videoMediaName}_Dọc.mp4`;

        return roleplayRepo.update(id, {
          urlThumb: thumbnailUrl,
          urlLargeThumb: horizontalImageUrl,
          lessonBackground: horizontalImageUrl,
          avatar: avatarUrl,
          thumbnailUrl,
          avatarUrl,
          horizontalImageUrl,
          silentVideoUrl,
          speakVideoUrl,
          horizontalVideoUrl,
          verticalVideoUrl,
        });
      }),
    );

    this.logger.log(`Seed media done: ${roleplays.length} roleplays updated.`);
  }

  private toRoleplayMediaName(value: string) {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\p{L}\p{N}]+/gu, '_')
      .replace(/^_+|_+$/g, '');
  }

  private toRoleplayImageMediaName(value: string) {
    const overrides: Record<string, string> = {
      Airport_Check_in: 'Airport_Check-in',
      Hotel_Check_in_Complaint: 'Hotel_Check-in_Complaint',
      Speaking_test_Part_1: 'Speaking_Test_Part_1',
      Speaking_test_Part_2_3: 'Speaking_Test_Part_2_3',
      Free_Talk_Any_Topic: 'Free_Talk__Any_Topic',
    };

    return overrides[value] ?? value;
  }

  private toRoleplayVideoMediaName(value: string) {
    const overrides: Record<string, string> = {
      Airport_Check_in: 'Airport_Check-in',
      Hotel_Check_in_Complaint: 'Hotel_Check-in_Complaint',
      Speaking_test_Part_1: 'Speaking_Test_Part_1',
      Speaking_test_Part_2_3: 'Speaking_Test_Part_2_3',
    };

    return overrides[value] ?? value;
  }

  private getSilentVideoUrl(mediaName: string, baseUrl: string) {
    const filenames: Record<string, string> = {
      Making_Local_Friends_Abroad: `${mediaName}.mp4`,
      Workplace_Conflict: `${mediaName}.mp4`,
    };

    return `${baseUrl}/${filenames[mediaName] ?? `${mediaName}_Silent.mp4`}`;
  }

  private getSpeakVideoUrl(mediaName: string, baseUrl: string) {
    return `${baseUrl}/${mediaName}_Speak.mp4`;
  }
}
