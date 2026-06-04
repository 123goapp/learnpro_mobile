import { LearningLevel } from '@modules/learning/entities/level.entity';
import { BlockType, CacheService } from '../../../common/cache/cache.service';
import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { LearningLesson } from '../../learning/entities/lesson.entity';
import {
  CreateUserProgressLessonHistoryDto,
  LearningQuestionHistoryDto,
  UpdateUserProgressHistoryDto,
  UpdateUserProgressLessonHistoryDto,
  UserProgressLessonHistoryQueryDto,
} from '../dtos/progress-lesson.dto';
import { UserProgressLearningLessonHistory } from '../entities/history-progress-learning-lesson.entity';
import { UserProgressHistory } from '../entities/history-progress-learning.entity';
import { EvaluationHistory } from '@modules/evaluation/entities/evalution-history.entity';
import { EvaluationTypeEnum } from '@modules/evaluation/const/evaluation.const';
import { ILessonInfo } from '../interfaces/history.interface';
import { LessonHistoryService } from './lesson-history.service';
import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';

@Injectable()
export class UserProgressLessonHistoryService {
  private readonly apiDeleteHistory = process.env.API_HISTORY_DELETE;
  private readonly logger = new Logger(UserProgressLessonHistoryService.name);
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(UserProgressHistory)
    private readonly historyRepo: Repository<UserProgressHistory>,
    @InjectRepository(LearningLevel)
    private readonly levelRepository: Repository<LearningLevel>,
    private readonly cacheService: CacheService,
    private readonly lessonHistoryService: LessonHistoryService,
    private readonly cacheInvalidation: CacheInvalidationService,
  ) {}

  // Cập nhật phương thức create để truyền userId
  async create(body: CreateUserProgressLessonHistoryDto): Promise<ILessonInfo> {
    const { userId, lessonId } = body;

    // await this.dataSource.transaction(async (manager) => {
    // const userProgressHistory = await this.getOrCreateUserProgressHistory(
    //   manager,
    //   userId,
    //   lessonId,
    //   false
    // );
    // await this.upsertUserLearningLessonHistories(
    //   manager,
    //   userProgressHistory.id,
    //   questions,
    //   blockType,
    //   step
    // );
    // });

    return this.getInfoLesson(lessonId, userId); // Truyền thêm userId
  }

  async getInfoLesson(id: number, userId?: string): Promise<ILessonInfo> {
    const methodName = 'getInfoLesson';
    const lessonRepo = this.dataSource.getRepository(LearningLesson);

    let result;

    try {
      result = await lessonRepo
        .createQueryBuilder('lesson')
        .leftJoinAndSelect('lesson.unit', 'unit')
        .leftJoin('lesson.contents', 'contents')
        .where('lesson.id = :id', { id })
        .select([
          'lesson.id',
          'lesson.order',
          'lesson.title', // Thêm title của lesson hiện tại
          'unit.id as "unitId"',
          'unit.levelId as "levelId"',
          'contents.exerciseWordsCount AS "totalWords"',
          'contents.exerciseGrammarCount AS "totalGrammars"',
        ])
        .groupBy(
          'lesson.id, lesson.title, unit.id, contents.exerciseWordsCount, contents.exerciseGrammarCount',
        )
        .getRawAndEntities();
    } catch (error) {
      this.logger.error(
        `[${methodName}] Failed to get learning lesson with id ${id}`,
        error.stack,
        'ProgressLessonService',
      );
      throw new InternalServerErrorException(
        `[${methodName}] Failed to get learning lesson with id ${id}`,
      );
    }
    const currentLesson = result.entities[0];
    if (!currentLesson) {
      throw new NotFoundException(`Lesson with ID ${id} not found`);
    }

    const { totalWords, totalGrammars, unitId, levelId } = result.raw[0] || {
      totalWords: 0,
      totalGrammars: 0,
      unitId: null,
      levelId: null,
    };

    let totalLessonsInLevel: number | undefined;
    let lessonsInLevel: LearningLesson[] = [];
    type NextLessonRaw = {
      lesson_id?: number;
      lesson_title?: string;
      lesson_order?: number;
      unit_id?: number;
      unit_levelId?: number;
      uph_status?: boolean;
    };
    let nextLessonData: NextLessonRaw | null;

    try {
      [totalLessonsInLevel, lessonsInLevel, nextLessonData] = await Promise.all([
        levelId ? lessonRepo.count({ where: { unit: { levelId } } }) : Promise.resolve(0),
        lessonRepo.find({
          where: { unit: { levelId } },
          order: { order: 'ASC' },
        }),
        lessonRepo
          .createQueryBuilder('lesson')
          .innerJoinAndSelect('lesson.unit', 'unit')
          .leftJoin(
            UserProgressHistory,
            'uph',
            'uph.lessonId = lesson.id AND uph.userId = :userId',
            {
              userId,
            },
          )
          .select([
            'lesson.id',
            'lesson.title',
            'lesson.order',
            'unit.id',
            'unit.levelId',
            'uph.status',
          ])
          .where('lesson.id = :nextId', { nextId: id + 1 })
          .getRawOne<NextLessonRaw>(),
      ]);
    } catch (error) {
      this.logger.error(
        `[${methodName}] Failed to fetch lesson data with level ${levelId} and usedId ${userId}`,
        error.stack,
        'ProgressLessonService',
      );
      throw new InternalServerErrorException(
        `[${methodName}] Failed to fetch lesson data with level ${levelId} and userId ${userId}`,
      );
    }

    return {
      currentLesson: lessonsInLevel.findIndex((l) => l.id === id) + 1,
      currentLessonId: id,
      currentLessonTitle: currentLesson.title, // Title của lesson hiện tại
      orderCurrentLesson: currentLesson.order,
      unitCurrentLesson: unitId,
      levelCurrentLesson: levelId,
      totalLessonsInLevel,
      totalWords: parseInt(totalWords) || 0,
      totalGrammars: parseInt(totalGrammars) || 0,
      nextLesson: nextLessonData?.lesson_title || null,
      idNextLesson: nextLessonData?.lesson_id || null,
      orderNextLesson: nextLessonData?.lesson_order || null,
      unitNextLesson: nextLessonData?.unit_id || null,
      levelNextLesson: nextLessonData?.unit_levelId || null,
      statusNextLesson: !nextLessonData ? null : nextLessonData?.uph_status != null,
    };
  }

  async getLatestLessonInfo(userId: string): Promise<LearningLesson> {
    const methodName = 'getLastestLessonInfo';
    // Subquery lấy lesson mới nhất có status; = true
    try {
      const lastActiveLessonSubQ = this.dataSource
        .createQueryBuilder()
        .subQuery()
        .select('uph2.lessonId')
        .from(UserProgressHistory, 'uph2')
        .where('uph2.userId = :userId')
        .andWhere('uph2.status IS TRUE')
        .orderBy('uph2.lessonId', 'DESC')
        .limit(1)
        .getQuery();

      // Subquery kiểm tra completionStatus = true cho lesson mới nhất
      const completedCheckSubQ = this.dataSource
        .createQueryBuilder()
        .subQuery()
        .select('1')
        .from(UserProgressHistory, 'uph3')
        .where('uph3.userId = :userId')
        .andWhere(`uph3.lessonId = ${lastActiveLessonSubQ}`)
        .andWhere('uph3.completionStatus IS TRUE')
        .getQuery();

      const qb = this.dataSource
        .getRepository(LearningLesson)
        .createQueryBuilder('lesson')
        .leftJoin('lesson.unit', 'unit')
        .leftJoin(UserProgressHistory, 'uph', 'uph.lessonId = lesson.id AND uph.userId = :userId', {
          userId,
        })
        .select([
          'lesson.id AS "lessonId"',
          'lesson.title AS "lessonTitle"',
          'lesson.order AS "lessonOrder"',
          'unit.id AS "unitId"',
          'unit.levelId AS "level"',
          'uph.blockTypeCurrent AS "blockTypeCurrent"',
          'uph.stepCurrent AS "stepCurrent"',
          'uph.status AS "status"',
          'uph.completionStatus AS "completionStatus"',
        ])
        .where(`lesson.id = (${lastActiveLessonSubQ}) + 1 AND EXISTS (${completedCheckSubQ})`)
        .orWhere(`lesson.id = ${lastActiveLessonSubQ} AND NOT EXISTS (${completedCheckSubQ})`)
        .setParameter('userId', userId);

      return qb.getRawOne();
    } catch (error) {
      this.logger.error(
        `[${methodName}] Failed to get histories and user progress`,
        error.stack,
        'ProgressLessonService',
      );
      throw new InternalServerErrorException(
        `[${methodName}] Failed to get histories and user progress`,
      );
    }
  }

  async getOrCreateUserProgressHistory(
    manager: EntityManager,
    userId: string,
    lessonId: number,
    completionStatus?: boolean,
  ): Promise<UserProgressHistory> {
    const methodName = 'getOrCreateUserProgressHistory';
    try {
      const repo = manager.getRepository(UserProgressHistory);

      let status = await repo.findOne({
        where: { userId, lessonId },
      });

      if (!status) {
        status = repo.create({
          userId,
          lessonId,
          status: true,
          stepCurrent: 1,
          completionStatus,
        });
        status = await manager.save(status);
      } else if (completionStatus === false && status.completionStatus === null) {
        status.completionStatus = false;
        status = await manager.save(status);
      }

      return status;
    } catch (error) {
      this.logger.error(
        `[${methodName}] Failed to get or create user progress history`,
        error.stack,
        'ProgressLessonService',
      );
      throw new InternalServerErrorException(
        `[${methodName}] Failed to get or create user progress history`,
      );
    }
  }

  private async upsertUserLearningLessonHistories(
    manager: EntityManager,
    userProgressHistoryId: number,
    questions: LearningQuestionHistoryDto[],
    blockType: BlockType,
    step: number,
  ): Promise<void> {
    const repo = manager.getRepository(UserProgressLearningLessonHistory);

    // Lấy tất cả status hiện tại một lần duy nhất
    const existingRecords = await repo.find({
      where: {
        userProgressHistoryId,
        // blockType,
      },
    });
    const statusMap = new Map(existingRecords.map((record) => [record.id, record]));

    const toSave = questions.map((question) => {
      const updatedFields = Object.fromEntries(
        Object.entries({
          ...question,
          blockType,
          step,
        }).filter(([_, value]) => value !== undefined && value !== null),
      );

      const existing = statusMap.get(question?.id);

      if (existing) {
        return Object.assign(existing, updatedFields);
      } else {
        return repo.create({
          ...updatedFields,
          userProgressHistoryId,
        });
      }
    });
    await manager.save(toSave);
  }

  // private async updateUserProgressHistoryIfCompleted(
  //   userProgressHistoryId: number,
  //   lessonId: number
  // ): Promise<boolean> {
  //   const learningLessonHistoryRepo = this.dataSource.getRepository(
  //     UserProgressLearningLessonHistory
  //   );
  //   const questionRepo = this.dataSource.getRepository(LearningLessonQuestion);
  //   const progressHistoryRepo =
  //     this.dataSource.getRepository(UserProgressHistory);

  //   const [userAnsweredCount, totalQuestionCount] = await Promise.all([
  //     learningLessonHistoryRepo.count({
  //       where: {
  //         userProgressHistoryId,
  //         completed: true,
  //       },
  //     }),
  //     questionRepo.count({
  //       where: {
  //         lesson: { id: lessonId },
  //       },
  //     }),
  //   ]);

  //   const completionPercentage = Math.min(
  //     (userAnsweredCount / totalQuestionCount) * 100,
  //     100
  //   );
  //   const completionStatus = completionPercentage >= 100;

  //   await progressHistoryRepo.update(userProgressHistoryId, {
  //     completionPercentage,
  //     completionStatus,
  //   });

  //   return completionStatus;
  // }

  async unLockLearningLessonHistory(
    data: UpdateUserProgressLessonHistoryDto,
  ): Promise<UserProgressHistory> {
    const { userId, lessonId } = data;
    if (!userId || !lessonId) {
      throw new BadRequestException('userId and lessonId are required');
    }

    return this.getOrCreateUserProgressHistory(this.dataSource.manager, userId, lessonId);
  }

  async updateUserProgressHistoryDto(
    data: UpdateUserProgressHistoryDto,
  ): Promise<UserProgressHistory> {
    const methodName = 'updateUserProgressHistoryDto';
    const { userId, lessonId, blockTypeCurrent, stepCurrent, completionStatus } = data;

    const userProgressHistory = await this.getOrCreateUserProgressHistory(
      this.dataSource.manager,
      userId,
      lessonId,
    );

    try {
      const updatedFields = Object.fromEntries(
        Object.entries({
          blockTypeCurrent,
          completionStatus,
          stepCurrent,
        }).filter(([_, value]) => value !== undefined && value !== null),
      );

      Object.assign(userProgressHistory, updatedFields);
      const saved = await this.dataSource.manager.save(userProgressHistory);
      if (userId && lessonId) {
        await this.lessonHistoryService.syncFromLearning(userId, lessonId);
      }
      return saved;
    } catch (error) {
      this.logger.error(
        `[${methodName}] Failed to update user progress history`,
        error.stack,
        'ProgressLessonService',
      );
    }
  }

  // async getLearningLessonHistoryByUserLessonBlock(
  //   query: UserProgressLessonHistoryQueryDto
  // ): Promise<UserProgressLearningLessonHistory[]> {
  //   const { userId, lessonId, blockType, step } = query;

  //   const qb = this.dataSource
  //     .getRepository(UserProgressLearningLessonHistory)
  //     .createQueryBuilder('history')
  //     .innerJoin('history.userProgressHistory', 'uph')
  //     .where('uph.userId = :userId', { userId })
  //     .andWhere('uph.lessonId = :lessonId', { lessonId });

  //   // ✅ Bộ lọc linh hoạt (nếu có)
  //   if (blockType != null) {
  //     qb.andWhere('history.blockType = :blockType', { blockType });
  //   }

  //   if (step != null) {
  //     qb.andWhere('history.step = :step', { step });
  //   }

  //   // ✅ Lấy các trường cần thiết
  //   qb.select([
  //     'history.id AS "id"',
  //     'history.userProgressHistoryId AS "userProgressHistoryId"',
  //     'history.blockType AS "blockType"',
  //     'history.step AS "step"',
  //     'history.text AS "text"',
  //     'history.userType AS "userType"',
  //     'history.voiceType AS "voiceType"',
  //     'history.translateQuestion AS "translateQuestion"',
  //     'history.hint AS "hint"',
  //     'history.isCorrect AS "isCorrect"',
  //     'history.aiFeedback AS "aiFeedback"',
  //     'history.attemptNumber AS "attemptNumber"',
  //     'history.isLocked AS "isLocked"',
  //     'history.isReport AS "isReport"',
  //     'history.speed AS "speed"',
  //     'history.sequence AS "sequence"',
  //     'history.metadata AS "metadata"',
  //     'history.createdAt AS "createdAt"',
  //     'history.updatedAt AS "updatedAt"',
  //   ]);

  //   qb.orderBy(
  //     'CASE WHEN history.sequence IS NULL THEN 1 ELSE 0 END',
  //     'ASC'
  //   );

  //   qb.orderBy(`
  //   CASE
  //     WHEN history.sequence IS NULL THEN 1
  //     ELSE 0
  //   END
  // `, 'ASC');

  //   qb.addOrderBy(`
  //     CASE
  //         WHEN history.sequence IS NULL THEN history."createdAt"::text
  //         ELSE history.sequence::text
  //     END
  //     `, 'ASC');

  //   // ✅ Trả về dữ liệu
  //   const result = await qb.getRawMany();

  //   console.log("Result: ", result);

  //   // ✅ Map lại dữ liệu (optional - để giữ đúng kiểu entity)
  //   return result.map((row) => ({
  //     id: row.id,
  //     userProgressHistoryId: row.userProgressHistoryId,
  //     blockType: row.blockType,
  //     step: row.step,
  //     text: row.text,
  //     userType: row.userType,
  //     voiceType: row.voiceType,
  //     translateQuestion: row.translateQuestion,
  //     hint: row.hint,
  //     isCorrect: row.isCorrect,
  //     aiFeedback: row.aiFeedback,
  //     attemptNumber: row.attemptNumber,
  //     isLocked: row.isLocked,
  //     isReport: row.isReport,
  //     speed: row.speed,
  //     metadata: row.metadata,
  //     sequence: row.sequence,
  //     createdAt: row.createdAt,
  //     updatedAt: row.updatedAt,
  //   })) as UserProgressLearningLessonHistory[];
  // }

  async getLearningLessonHistoryByUserLessonBlock(
    query: UserProgressLessonHistoryQueryDto,
  ): Promise<UserProgressLearningLessonHistory[]> {
    const methodName = 'getLearningLessonHistoryByUserLessonBlock';
    const { userId, lessonId, blockType, step } = query;

    try {
      const qb = this.dataSource
        .getRepository(UserProgressLearningLessonHistory)
        .createQueryBuilder('history')
        .innerJoin('history.userProgressHistory', 'uph')
        .where('uph.userId = :userId', { userId })
        .andWhere('uph.lessonId = :lessonId', { lessonId });

      // ✅ Bộ lọc linh hoạt
      if (blockType != null) {
        qb.andWhere('history.blockType = :blockType', { blockType });
      }

      if (step != null) {
        qb.andWhere('history.step = :step', { step });
      }

      // ✅ Select fields
      qb.select([
        'history.id AS "id"',
        'history.userProgressHistoryId AS "userProgressHistoryId"',
        'history.blockType AS "blockType"',
        'history.step AS "step"',
        'history.text AS "text"',
        'history.userType AS "userType"',
        'history.voiceType AS "voiceType"',
        'history.translateQuestion AS "translateQuestion"',
        'history.hint AS "hint"',
        'history.isCorrect AS "isCorrect"',
        'history.aiFeedback AS "aiFeedback"',
        'history.attemptNumber AS "attemptNumber"',
        'history.isLocked AS "isLocked"',
        'history.isReport AS "isReport"',
        'history.speed AS "speed"',
        'history.sequence AS "sequence"',
        'history.metadata AS "metadata"',
        'history.createdAt AS "createdAt"',
        'history.updatedAt AS "updatedAt"',
      ]);

      // 🔥 FIX: Sắp xếp đơn giản và rõ ràng
      // Ưu tiên: sequence ASC, nếu null thì fallback sang createdAt ASC
      qb.orderBy('history.sequence IS NULL', 'ASC') // 0 = có sequence, 1 = null
        .addOrderBy('history.sequence', 'ASC') // sort sequence nếu có
        .addOrderBy('history.createdAt', 'ASC'); // fallback cho null

      const result = await qb.getRawMany();
      // Map lại dữ liệu
      return result.map((row) => ({
        id: row.id,
        userProgressHistoryId: row.userProgressHistoryId,
        blockType: row.blockType,
        step: row.step,
        text: row.text,
        userType: row.userType,
        voiceType: row.voiceType,
        translateQuestion: row.translateQuestion,
        hint: row.hint,
        isCorrect: row.isCorrect,
        aiFeedback: row.aiFeedback,
        attemptNumber: row.attemptNumber,
        isLocked: row.isLocked,
        isReport: row.isReport,
        speed: row.speed,
        metadata: row.metadata,
        sequence: row.sequence,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      })) as UserProgressLearningLessonHistory[];
    } catch (error) {
      this.logger.error(
        `[${methodName}] Get learning lesson history user lesson block`,
        error.stack,
        'ProgressLessonService',
      );
    }
  }

  async unlockLessonBelowLevelNew(userId: string, levelId: number): Promise<void> {
    const methodName = 'unlockLessonBelowLevelNew';
    try {
      await this.dataSource.transaction(async (manager) => {
        const lessonRepo = manager.getRepository(LearningLesson);
        const progressRepo = manager.getRepository(UserProgressHistory);
        await progressRepo.delete({ userId });

        // 2. Lấy bài đầu tiên trong level
        const firstLesson = await lessonRepo
          .createQueryBuilder('lesson')
          .innerJoin('lesson.unit', 'unit')
          .where('unit.levelId = :levelId', { levelId })
          .orderBy('lesson.id', 'ASC')
          .getOne();

        if (!firstLesson) {
          throw new BadRequestException('Không có bài học nào trong level này');
        }

        // 3. Tạo progress cho bài đầu tiên
        const newProgress = progressRepo.create({
          lessonId: firstLesson.id,
          userId,
          status: true,
          stepCurrent: null,
          completedSteps: 0,
          totalSteps: 0,
          completionPercentage: 0,
        });

        await progressRepo.save(newProgress);
      });
    } catch (error) {
      this.logger.error(
        `[${methodName}] Failed to unlock lessons below level`,
        error.stack,
        'ProgressLessonService',
      );
      throw new InternalServerErrorException('Failed to unlock lessons below level');
    }
  }

  async unlockLessonsBelowLevel(
    userId: string,
    levelId: number,
    statusUserHistories?: boolean,
  ): Promise<void> {
    const methodName = 'unlockLessonsBelowLevel';
    if (!statusUserHistories) {
      await this.unlockLessonBelowLevelNew(userId, levelId);
      return;
    }

    try {
      await this.dataSource.transaction(async (manager) => {
        const lessonRepo = manager.getRepository(LearningLesson);
        const progressRepo = manager.getRepository(UserProgressHistory);

        // 1. Lấy tất cả lessonId thuộc các unit có levelId < levelId
        const lessons = await lessonRepo
          .createQueryBuilder('lesson')
          .innerJoin('lesson.unit', 'unit')
          .where('unit.levelId < :levelId', { levelId })
          .select(['lesson.id'])
          .getMany();

        const lessonIds = lessons.map((l) => l.id);

        if (lessonIds.length === 0) return;

        // 2. Lấy toàn bộ progress đã tồn tại của user cho những lesson này
        const existingProgress = await progressRepo.find({
          where: {
            userId,
            lessonId: In(lessonIds),
          },
          select: ['lessonId'],
        });

        const existingLessonIds = new Set(existingProgress.map((p) => p.lessonId));

        // 3. Update status = true cho các progress đã tồn tại
        if (existingLessonIds.size > 0) {
          // await progressRepo.update(
          //   {
          //     userId,
          //     lessonId: In([...existingLessonIds]),
          //   },
          //   {
          //     status: true,
          //   }
          // );
          await progressRepo
            .createQueryBuilder()
            .update()
            .set({
              status: true,
            })
            .where('userId = :userId', { userId })
            .andWhere('lessonId IN (:...lessonIds)', {
              lessonIds: [...existingLessonIds],
            })
            .andWhere('(status IS NULL OR status = false)')
            .execute();
        }

        // 4. Tạo danh sách progress mới cần insert
        const newProgress = lessonIds
          .filter((id) => !existingLessonIds.has(id))
          .map((lessonId) =>
            progressRepo.create({
              userId,
              lessonId,
              status: true,
              stepCurrent: null,
              completedSteps: 0,
              totalSteps: 0,
              completionPercentage: 0,
            }),
          );

        // 5. Batch insert
        if (newProgress.length > 0) {
          await progressRepo.save(newProgress);
        }
      });
    } catch (error) {
      this.logger.error(
        `[${methodName}] Failed to unlock lessons below level`,
        error.stack,
        'ProgressLessonService',
      );
      throw new InternalServerErrorException('Failed to unlock lessons below level');
    }
  }

  // async unlockLessonsBelowLevel(userId: string, levelId: number): Promise<void> {
  //   await this.dataSource.transaction(async (manager) => {
  //     const lessonRepo = manager.getRepository(LearningLesson);
  //     const progressRepo = manager.getRepository(UserProgressHistory);
  //     const blockRepo = manager.getRepository(Block); // ✅ Thêm blockRepo

  //     const lessons = await lessonRepo
  //       .createQueryBuilder('lesson')
  //       .innerJoin('lesson.unit', 'unit')
  //       .where('unit.levelId < :levelId', { levelId })
  //       .select(['lesson.id'])
  //       .getMany();

  //     const lessonIds = lessons.map((l) => l.id);
  //     if (lessonIds.length === 0) return;

  //     const existingProgress = await progressRepo.find({
  //       where: { userId, lessonId: In(lessonIds) },
  //       select: ['lessonId'],
  //     });

  //     const existingLessonIds = new Set(existingProgress.map((p) => p.lessonId));

  //     // ✅ Tạo progress KHÔNG CÓ blockTypeCurrent (sẽ được set khi startLesson)
  //     const newProgress = lessonIds
  //       .filter((id) => !existingLessonIds.has(id))
  //       .map((lessonId) =>
  //         progressRepo.create({
  //           userId,
  //           lessonId,
  //           status: true,
  //           // ✅ KHÔNG set blockTypeCurrent và stepCurrent ở đây
  //           // Sẽ được set trong startLessonSteps
  //         })
  //       );

  //     if (newProgress.length > 0) {
  //       await progressRepo.save(newProgress);
  //     }
  //   });
  // }

  // async findLessonQuestionsWithStatus(
  //   query: UserProgressLessonHistoryQueryDto
  // ): Promise<IQuestionStatus[]> {
  //   const { userId, lessonId } = query;

  //   // Fetch questions for the lesson
  //   const questions = await this.dataSource
  //     .getRepository(LearningLessonQuestion)
  //     .find({
  //       where: { lesson: { id: lessonId } },
  //       relations: [
  //         'userStatuses',
  //         'userStatuses.userProgressHistory',
  //         'userStatuses.userProgressHistory.user',
  //       ],
  //       order: { id: 'ASC' },
  //     });

  //   return questions
  //     .map((question) => {
  //       // Find status for the user and lesson
  //       const status = (question.userStatuses || []).find(
  //         (userStatus) =>
  //           userStatus.userProgressHistory?.user?.id === userId &&
  //           userStatus.userProgressHistory?.lessonId === lessonId
  //       );

  //       return {
  //         id: question.id,
  //         questionText: question.questionText,
  //         audioUrl: question.audioUrl,
  //         videoUrl: question.videoUrl,
  //         suggestionAnswer: question.suggestionAnswer,
  //         similarityThreshold: question.similarityThreshold,
  //         feedbackTiers: question.feedbackTiers,
  //         answer: status?.answer ?? null,
  //         voiceType: status?.voiceType ?? null,
  //         translateQuestion: status?.translateQuestion ?? null,
  //         speed: status?.speed ?? null,
  //         isReport: status?.isReport ?? null,
  //         // status: status?.completed ?? null,
  //       };
  //     })
  //     .sort((a, b) => a.id - b.id); // Sort by questionId
  // }

  // async deleteUserProgress(
  //   query: UpdateUserProgressLessonHistoryDto
  // ): Promise<void> {
  //   const { userId, lessonId, isAll } = query;

  //   try {
  //     await this.dataSource.transaction(async (manager) => {
  //       if (isAll) {
  //         // === Xoá toàn bộ lịch sử học của user (bỏ qua lessonId) ===

  //         // Lấy tất cả progressId của user
  //         const userProgressList = await manager
  //           .getRepository(UserProgressHistory)
  //           .find({
  //             where: { userId },
  //             select: ['id'],
  //           });

  //         if (!userProgressList || userProgressList.length === 0) {
  //           throw new BadRequestException(
  //             'Không tìm thấy bất kỳ tiến trình học nào cho user này'
  //           );
  //         }

  //         const ids = userProgressList.map((p) => p.id);
  //         // Xoá bản ghi con trước
  //         await manager
  //           .createQueryBuilder()
  //           .delete()
  //           .from(UserProgressLearningLessonHistory)
  //           .where('"userProgressHistoryId" IN (:...ids)', { ids })
  //           .execute();

  //         // Xoá bản ghi cha
  //         await manager
  //           .createQueryBuilder()
  //           .update(UserProgressHistory)
  //           .where('"userId" = :userId', { userId })
  //           .set({
  //             completionStatus: null,
  //             blockTypeCurrent: BlockType.WARM_UP,
  //           })
  //           .execute();
  //       } else {
  //         // === Xoá lịch sử theo userId + lessonId ===
  //         const userProgress = await manager
  //           .getRepository(UserProgressHistory)
  //           .findOne({
  //             where: { userId, lessonId },
  //           });

  //         if (!userProgress) {
  //           throw new BadRequestException(
  //             'Không tìm thấy tiến trình học cho user và bài học này'
  //           );
  //         }
  //         const userProgressHistoryId = userProgress.id;
  //         // Xoá các bản ghi con
  //         await manager
  //           .createQueryBuilder()
  //           .delete()
  //           .from(UserProgressLearningLessonHistory)
  //           .where('"userProgressHistoryId" = :id', {
  //             id: userProgressHistoryId,
  //           })
  //           .execute();

  //         // Cập nhật completionStatus = false trong UserProgressHistory
  //         await manager
  //           .createQueryBuilder()
  //           .update(UserProgressHistory)
  //           .set({
  //             completionStatus: null,
  //             blockTypeCurrent: BlockType.WARM_UP,
  //           })
  //           .where('id = :id', { id: userProgressHistoryId })
  //           .execute();
  //       }
  //     });
  //   } catch (error) {
  //     throw new BadRequestException(
  //       `Không thể xoá tiến trình học: ${error.message}`
  //     );
  //   }
  // }

  // async deleteUserProgress(
  //   query: UpdateUserProgressLessonHistoryDto
  // ): Promise<void> {
  //   const { userId, lessonId, isAll, nativeLanguage } = query;

  //   try {
  //     await this.dataSource.transaction(async (manager) => {
  //       const progressRepo = manager.getRepository(UserProgressHistory);
  //       const historyRepo = manager.getRepository(UserProgressLearningLessonHistory);

  //       if (isAll) {
  //         // ✅ XÓA TOÀN BỘ lịch sử học
  //         const userProgressList = await progressRepo.find({
  //           where: { userId },
  //           select: ['id'],
  //         });

  //         if (!userProgressList || userProgressList.length === 0) {
  //           throw new BadRequestException(
  //             'Không tìm thấy tiến trình học nào'
  //           );
  //         }

  //         const ids = userProgressList.map((p) => p.id);

  //         // 1. Xóa bản ghi con
  //         await historyRepo
  //           .createQueryBuilder()
  //           .delete()
  //           .where('userProgressHistoryId IN (:...ids)', { ids })
  //           .execute();

  //         // 2. Reset hoặc XÓA progress (tuỳ logic của mày)
  //         // Option A: XÓA HOÀN TOÀN
  //         await progressRepo
  //           .createQueryBuilder()
  //           .delete()
  //           .where('userId = :userId', { userId })
  //           .execute();

  //         // Option B: CHỈ RESET (nếu muốn giữ lesson unlocked)
  //         // await progressRepo
  //         //     .createQueryBuilder()
  //         //     .update()
  //         //     .set({
  //         //         completionStatus: null,
  //         //         blockTypeCurrent: null,  // ✅ NULL thay vì WARM_UP
  //         //         stepCurrent: null,        // ✅ QUAN TRỌNG!
  //         //         completedSteps: 0,
  //         //         totalSteps: 0,
  //         //         completionPercentage: 0,
  //         //         // status: false,         // ✅ Nếu muốn lock lại lesson
  //         //     })
  //         //     .where('userId = :userId', { userId })
  //         //     .execute();

  //       } else {
  //         // ✅ XÓA theo lessonId cụ thể
  //         const userProgress = await progressRepo.findOne({
  //           where: { userId, lessonId, nativeLanguage },
  //         });

  //         if (!userProgress) {
  //           throw new BadRequestException(
  //             'Không tìm thấy tiến trình học cho bài học này'
  //           );
  //         }

  //         // 1. Xóa lịch sử con
  //         await historyRepo
  //           .createQueryBuilder()
  //           .delete()
  //           .where('userProgressHistoryId = :id', { id: userProgress.id })
  //           .execute();

  //         // 2. Reset progress (ĐÚNG CÁCH)
  //         await progressRepo
  //           .createQueryBuilder()
  //           .update()
  //           .set({
  //             completionStatus: null,
  //             blockTypeCurrent: null,
  //             stepCurrent: null,
  //             completedSteps: 0,
  //             totalSteps: 0,
  //             completionPercentage: 0,
  //             nativeLanguage
  //             // status: false,
  //           })
  //           .where('id = :id', { id: userProgress.id })
  //           .execute();
  //       }
  //     });
  //   } catch (error) {
  //     throw new BadRequestException(
  //       `Không thể xoá tiến trình học: ${error.message}`
  //     );
  //   }
  // }
  async deleteUserProgress(query: UpdateUserProgressLessonHistoryDto): Promise<void> {
    const methodName = 'deleteUserProgress';
    const { userId, lessonId, isAll } = query;

    try {
      const affectedLessonIds = new Set<number>();

      await this.dataSource.transaction(async (manager) => {
        const progressRepo = manager.getRepository(UserProgressHistory);
        const historyRepo = manager.getRepository(UserProgressLearningLessonHistory);
        const evaluationHistoryRepo = manager.getRepository(EvaluationHistory);

        if (isAll) {
          // ✅ XÓA TOÀN BỘ
          const userProgressList = await progressRepo.find({
            where: { userId },
            select: ['id'],
          });

          if (!userProgressList || userProgressList.length === 0) {
            throw new BadRequestException('Không tìm thấy tiến trình học nào');
          }

          const ids = userProgressList.map((p) => p.id);
          const lessonRows = await progressRepo.find({
            where: { userId },
            select: ['lessonId'],
          });
          lessonRows.forEach((row) => affectedLessonIds.add(row.lessonId));

          await this.cacheInvalidation.invalidateLearning(userId);
          await this.cacheInvalidation.invalidateLessonHistory(userId);

          // ✅ 1. XÓA CHILD TRƯỚC (QUAN TRỌNG!)
          await historyRepo.delete({
            userProgressHistoryId: In(ids),
          });

          // Xóa EvaluationHistory
          await evaluationHistoryRepo.delete({
            userId,
            evaluationType: EvaluationTypeEnum.LEARNING,
          });

          // ✅ 2. SAU ĐÓ MỚI XÓA PARENT
          await progressRepo.delete({
            userId,
          });

          // Bug 1: a full wipe starts a NEW learn attempt for every lesson, so
          // the LEARN +5 idempotency key
          // `complete_learn:<user>:<learningLessonId>:a<learnAttempt>` rolls over
          // and the reward can be earned again on re-completion. The summary rows
          // survive the wipe (only the source progress is deleted).
          await manager.query(
            `UPDATE "lesson_history_summary" SET "learnAttempt" = "learnAttempt" + 1 WHERE "userId" = $1`,
            [userId],
          );
        } else {
          // Find ALL rows for this (userId, lessonId) — there can be multiple
          // if the user has restarted the lesson before (the agent creates a
          // new row when previous one has completionStatus=true). If we only
          // operate on the first row, stale rows survive and the lesson list's
          // ORDER BY updatedAt query picks the wrong one → progress bar shows
          // 0% even after a learning session. Wipe ALL of them.
          const userProgresses = await progressRepo.find({
            where: { userId, lessonId },
          });

          if (!userProgresses.length) {
            throw new BadRequestException('Không tìm thấy tiến trình học cho bài học này');
          }

          affectedLessonIds.add(lessonId);
          const progressIds = userProgresses.map((p) => p.id);
          // Invalidate per-row attempt caches.
          await Promise.all(
            userProgresses.map((p) =>
              this.cacheService.invalidateAllAttempts(p.id, lessonId, userId),
            ),
          );

          // 1. Delete child turn history for all parent rows.
          await historyRepo.delete({
            userProgressHistoryId: In(progressIds),
          });

          // 2. Delete evaluation_histories.
          await evaluationHistoryRepo.delete({
            userId,
            lessonId,
            evaluationType: EvaluationTypeEnum.LEARNING,
          });

          // 3. Delete ALL parent rows entirely. The next LiveKit session
          // creates exactly one fresh row via get_or_create_progress_history,
          // so no duplicates can stack up between sessions.
          await progressRepo.delete({ id: In(progressIds) });

          // Bug 1: a learn reset starts a NEW learn attempt, so the LEARN +5
          // idempotency key `complete_learn:<user>:<learningLessonId>:a<learnAttempt>`
          // rolls over and the reward can be earned again on re-completion. The
          // learn source rows are DELETED on reset, so the counter cannot live on
          // them — it lives on the bundle-level lesson_history_summary row, which
          // survives. lessonId here == learningLessonId == bundle id (1:1 in
          // prod). Upsert so an agent-driven learn completion (which never creates
          // a summary row) still gets a counter to roll over.
          await manager.query(
            `INSERT INTO "lesson_history_summary" ("userId", "lessonId", "learnAttempt")
             VALUES ($1, $2, 2)
             ON CONFLICT ("userId", "lessonId")
             DO UPDATE SET "learnAttempt" = "lesson_history_summary"."learnAttempt" + 1`,
            [userId, lessonId],
          );
        }
      });

      if (isAll) {
        await this.cacheInvalidation.invalidateLearning(userId);
        await this.cacheInvalidation.invalidateLessonHistory(userId);
      } else if (lessonId) {
        await this.cacheInvalidation.invalidateLearning(userId, lessonId);
        await this.cacheInvalidation.invalidateLessonHistory(userId, lessonId);
        await this.lessonHistoryService.syncFromLearning(userId, lessonId);
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);

      if (
        message.includes('Không tìm thấy tiến trình học cho bài học này') ||
        message.includes('Không tìm thấy tiến trình học nào')
      ) {
        return;
      }

      this.logger.error(
        `[${methodName}] Delete user progress`,
        error instanceof Error ? error.stack : String(error),
        'ProgressLessonService',
      );
      throw new InternalServerErrorException(`Không thể xoá tiến trình học: ${message}`);
    }
  }

  async getHistoriesUsers(userId: string) {
    return await this.historyRepo.find({
      where: { userId },
      relations: ['userLearningLessonProgressHistory'],
    });
  }
}
