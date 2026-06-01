import { LearningContent } from '@modules/learning/entities/content.entity';
import { LearningGrammarPoint } from '@modules/learning/entities/grammar-point.entity';
import { LearningLesson } from '@modules/learning/entities/lesson.entity';
import { LearningLevel } from '@modules/learning/entities/level.entity';
import { LearningUnit } from '@modules/learning/entities/unit.entity';
import { LearningWord } from '@modules/learning/entities/word.entity';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import {
  Roleplay,
  TypeRoleplayLearning,
} from '@modules/role-play-livekit/entities/roleplay.entity';
import { RoleplayTask } from '@modules/role-play-livekit/entities/task-roleplay.entity';
import { Speak, TypeSpeak } from '@modules/speaks/entities/speak.entity';
import { SpeakStep, SpeakStepContents } from '@modules/speaks/entities/step.entity';
import { Step, StepContent } from '@modules/step/entities/step.entity';
import { Injectable } from '@nestjs/common';
import { convertCsvToLearnJson } from '@share/utils/export-json.learning.utils';
import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';
import { Level } from 'src/common/enums/level.enum';
import { DataSource } from 'typeorm';
import { LessonBundle } from '../entities/lesson-bundle.entity';

@Injectable()
export class SeedLessonsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly logger: WinstonLoggerService,
    private readonly cacheInvalidation: CacheInvalidationService,
  ) {}

  async importDataLessons() {
    const jsonLessons = await convertCsvToLearnJson(
      '/home/piincode/Desktop/ProxProject/learn-pro/data/Untitled spreadsheet - Sheet1 (9).csv',
    );

    const levelValue = (level?: number): string => {
      const numeric = level ?? Level.A1;
      return String(numeric);
    };

    const summary = {
      totalCsvLessons: jsonLessons.length,
      createdLessons: 0,
      skippedExistingLessons: 0,
      createdRoleplays: 0,
      reusedRoleplays: 0,
      createdSpeaks: 0,
      createdBundles: 0,
      skippedExistingBundles: 0,
    };

    await this.dataSource.transaction(async (manager) => {
      const levelRepo = manager.getRepository(LearningLevel);
      const unitRepo = manager.getRepository(LearningUnit);
      const lessonRepo = manager.getRepository(LearningLesson);
      const contentRepo = manager.getRepository(LearningContent);
      const wordRepo = manager.getRepository(LearningWord);
      const grammarRepo = manager.getRepository(LearningGrammarPoint);
      const stepRepo = manager.getRepository(Step);
      const stepContentRepo = manager.getRepository(StepContent);
      const roleplayRepo = manager.getRepository(Roleplay);
      const roleplayTaskRepo = manager.getRepository(RoleplayTask);
      const speakRepo = manager.getRepository(Speak);
      const speakStepRepo = manager.getRepository(SpeakStep);
      const speakStepContentRepo = manager.getRepository(SpeakStepContents);
      const bundleRepo = manager.getRepository(LessonBundle);

      const levelCache = new Map<string, LearningLevel>();
      const unitCache = new Map<string, LearningUnit>();

      for (const item of jsonLessons) {
        const levelName = levelValue(item.learning.level);
        let level = levelCache.get(levelName);
        if (!level) {
          level =
            (await levelRepo.findOne({ where: { name: levelName } })) ??
            levelRepo.create({ name: levelName, description: '' });
          level = await levelRepo.save(level);
          levelCache.set(levelName, level);
        }

        const unitId = item.learning.unitId ?? 0;
        const unitTitle = item.learning.unit?.title?.trim() ?? '';
        const unitCacheKey = `${level.id}:${unitId}:${unitTitle}`;
        let unit = unitCache.get(unitCacheKey);
        if (!unit) {
          unit =
            (await unitRepo.findOne({ where: { title: unitTitle, level: { id: level.id } } })) ??
            unitRepo.create({
              title: unitTitle,
              order: item.learning.unit?.order,
              totalLessons: 0,
              level: { id: level.id },
            });
          unit = await unitRepo.save(unit);
          unitCache.set(unitCacheKey, unit);
        }
        const lessonTitle = item.learning.title?.trim() ?? '';
        let lesson = await lessonRepo.findOne({
          where: {
            title: lessonTitle,
            order: item.learning.order,
            unit: { id: unit.id },
          },
        });
        let existingBundle: LessonBundle | null = null;
        if (!lesson) {
          summary.createdLessons += 1;
          lesson = lessonRepo.create({
            title: lessonTitle,
            description: item.learning.description ?? '',
            level: item.learning.level,
            icon: item.learning.icon ?? '',
            type: item.learning.type,
            order: item.learning.order,
            unit: { id: unit.id },
            isActive: item.learning.isActive ?? true,
            lesson_benchmark_time: item.learning.lesson_benchmark_time,
            steps: item.learning.steps ?? [],
            contents: item.learning.contents ?? [],
          });
          for (const content of lesson.contents ?? []) {
            content.lesson = lesson;
            for (const w of content.words ?? []) {
              w.content = content;
            }
            for (const g of content.grammarPoints ?? []) {
              g.content = content;
            }
          }
          lesson = await lessonRepo.save(lesson);
          await stepRepo.save(lesson.steps ?? []);
          await stepContentRepo.save(lesson.steps?.flatMap((s) => s.contents ?? []) ?? []);
          await contentRepo.save(lesson.contents ?? []);
          await wordRepo.save(lesson.contents?.flatMap((c) => c.words ?? []) ?? []);
          await grammarRepo.save(lesson.contents?.flatMap((c) => c.grammarPoints ?? []) ?? []);
        } else {
          summary.skippedExistingLessons += 1;
          existingBundle = await bundleRepo.findOne({
            where: { learningLessonId: lesson.id },
          });

          const importedSteps = item.learning.steps ?? [];

          const existingStepIds = (
            await stepRepo.find({ where: { lessonId: lesson.id }, select: ['id'] })
          ).map((s) => s.id);

          if (existingStepIds.length > 0) {
            await stepContentRepo
              .createQueryBuilder()
              .delete()
              .where('stepId IN (:...ids)', { ids: existingStepIds })
              .execute();
            await stepRepo.delete(existingStepIds);
          }

          if (importedSteps.length > 0) {
            const stepsToInsert = importedSteps.map((importedStep) =>
              stepRepo.create({
                ...importedStep,
                contents: [],
                lessonId: lesson.id,
                userAction: importedStep.userAction ?? false,
              }),
            );

            const savedSteps = await stepRepo.save(stepsToInsert);
            const stepContentsByKey = new Map<string, StepContent>();
            for (const [index, savedStep] of savedSteps.entries()) {
              for (const content of importedSteps[index]?.contents ?? []) {
                const key = `${savedStep.id}|${content.language ?? ''}`;
                stepContentsByKey.set(
                  key,
                  stepContentRepo.create({
                    ...content,
                    step: savedStep,
                  }),
                );
              }
            }

            const stepContentsToInsert = Array.from(stepContentsByKey.values());
            if (stepContentsToInsert.length > 0) {
              await stepContentRepo.save(stepContentsToInsert);
            }
          }

          await lessonRepo.update(
            { id: lesson.id },
            {
              title: lessonTitle,
              description: item.learning.description ?? '',
              level: item.learning.level,
              icon: item.learning.icon ?? '',
              type: item.learning.type,
              order: item.learning.order,
              isActive: item.learning.isActive ?? true,
              lesson_benchmark_time: item.learning.lesson_benchmark_time,
            },
          );
        }

        const scenarioTag = item.roleplay.name ?? '';
        let roleplay: Roleplay | null = null;
        // Update roleplay dù lesson có tồn tại hay không
        if (scenarioTag) {
          roleplay = await roleplayRepo.findOne({
            where: [
              {
                name: scenarioTag,
                typeLearning: TypeRoleplayLearning.LEARNING,
              },
            ],
          });

          if (!roleplay) {
            summary.createdRoleplays += 1;
            roleplay = roleplayRepo.create({
              ...item.roleplay,
              scenarioTag,
              roleAI: item.roleplay.roleAI ?? '',
              roleLearner: item.roleplay.roleLearner ?? '',
              tasks: item.roleplay.tasks ?? [],
              typeLearning: TypeRoleplayLearning.LEARNING,
            });
            roleplay = await roleplayRepo.save(roleplay);
            const tasks = (roleplay.tasks ?? []).map((t) => {
              t.roleplay = roleplay!;
              if (!t.example) t.example = '';
              return t;
            });
            await roleplayTaskRepo.save(tasks);
          } else {
            summary.reusedRoleplays += 1;
            roleplay.roleLearner = item.roleplay.roleLearner ?? '';
            roleplay.roleAI = item.roleplay.roleAI ?? '';
            await roleplayRepo.save(roleplay);
          }
        }

        if (lesson) {
          if (!existingBundle) {
            summary.createdSpeaks += 1;
            const speak = speakRepo.create({
              ...item.speak,
              levelId: level.id,
              typeLearning: TypeSpeak.LEARNING,
              steps: item.speak.steps ?? [],
            });
            const savedSpeak = await speakRepo.save(speak);
            const steps = (savedSpeak.steps ?? []).map((st) => {
              st.speak = savedSpeak;
              st.speakId = savedSpeak.id;
              if (!st.example && (st as unknown as { example?: string }).example !== undefined) {
                st.example = '';
              }
              return st;
            });
            await speakStepRepo.save(steps);
            const stepContents = steps.flatMap((st) =>
              (st.speakContents ?? []).map((c) => {
                c.step = st;
                return c;
              }),
            );
            await speakStepContentRepo.save(stepContents);

            const bundle = bundleRepo.create({
              unitId: unit?.id,
              learningLessonId: lesson.id,
              roleplayId: roleplay?.id,
              speakId: savedSpeak.id,
            });
            await bundleRepo.save(bundle);
            summary.createdBundles += 1;
          } else {
            summary.skippedExistingBundles += 1;
          }
        }
      }
    });

    await Promise.all([
      this.cacheInvalidation.invalidateLearning('', undefined),
      this.cacheInvalidation.invalidateLearningUnitDetail(),
    ]);

    this.logger.log(`Seeded ${jsonLessons.length} lessons from CSV`);
    return summary;
  }
}
