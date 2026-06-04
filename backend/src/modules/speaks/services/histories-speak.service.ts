import { EvaluationTypeEnum } from '@modules/evaluation/const/evaluation.const';
import { EvaluationHistory } from '@modules/evaluation/entities/evalution-history.entity';
import { LessonBundle } from '@modules/lessons/entities/lesson-bundle.entity';
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';
import { DataSource, Repository } from 'typeorm';
import { ProgressSpeak } from '../entities/progress-speak.entity';
import { SpeakWordHistory } from '../entities/speak-word-history.entity';
import { SpeakStepContents } from '../entities/step.entity';
import { Speak } from '../entities/speak.entity';

@Injectable()
export class SpeakProgressService {
  private readonly logger = new Logger(SpeakProgressService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly cacheInvalidationService: CacheInvalidationService,
    @InjectRepository(SpeakWordHistory)
    private readonly speakWordHistoryRepo: Repository<SpeakWordHistory>,
    @InjectRepository(ProgressSpeak) private readonly progressSpeak: Repository<ProgressSpeak>,
    @InjectRepository(SpeakStepContents)
    private readonly speakStepContentsRepo: Repository<SpeakStepContents>,
    @InjectRepository(Speak)
    private readonly speakRepo: Repository<Speak>,
    @InjectRepository(LessonBundle)
    private readonly lessonBundleRepo: Repository<LessonBundle>,
  ) {}

  async reset(speakHistoryId: number, userId: string) {
    const speakHistory = await this.progressSpeak.findOne({
      where: {
        lessonId: speakHistoryId,
        userId,
      },
      select: {
        id: true,
        userId: true,
        lessonId: true,
      },
    });

    if (!speakHistory) {
      return {
        success: true,
        message: 'Speak reset completed',
        data: {
          reset: true,
          status: 'completed',
          userId,
          speakHistoryId,
        },
      };
    }

    await this.resetSpeakInBackground({
      userId,
      lessonId: speakHistoryId,
    });

    return {
      success: true,
      message: 'Speak reset completed',
      data: {
        reset: true,
        status: 'completed',
        userId,
        speakHistoryId,
      },
    };
  }

  private async resetSpeakInBackground(payload: { userId: string; lessonId: number }) {
    const { userId, lessonId } = payload;

    this.logger.log(`[ResetSpeakBackground] Started userId=${userId}, lessonId=${lessonId}`);

    try {
      await this.dataSource.transaction(async (manager) => {
        const evaluationHistoryRepo = manager.getRepository(EvaluationHistory);
        const progressSpeakRepo = manager.getRepository(ProgressSpeak);
        const speakWordHistoryRepo = manager.getRepository(SpeakWordHistory);
        const speakStepContentsRepo = manager.getRepository(SpeakStepContents);

        const speak = await manager.getRepository(Speak).findOne({
          where: { id: lessonId },
          relations: ['steps', 'steps.speakContents'],
          // bỏ select để load đủ fields cho relations
        });

        if (!speak) {
          this.logger.warn(
            `[ResetSpeakBackground] Speak not found lessonId=${lessonId}, userId=${userId}`,
          );
          return;
        }

        // Gom tất cả contentIds rồi update 1 query thay vì N saves
        const contentIds = speak.steps
          .flatMap((step) => step.speakContents ?? [])
          .map((content) => content.id);

        const [deleteEvalResult, updateProgressResult, deleteWordHistoryResult] = await Promise.all(
          [
            // Update contents 1 lần nếu có
            contentIds.length
              ? speakStepContentsRepo
                  .createQueryBuilder()
                  .update()
                  .set({ isEvaluation: false })
                  .whereInIds(contentIds)
                  .execute()
              : Promise.resolve({ affected: 0 }),

            evaluationHistoryRepo.delete({
              userId,
              lessonId,
              evaluationType: EvaluationTypeEnum.SPEAK,
            }),

            progressSpeakRepo.update(
              { userId, lessonId },
              {
                currentWordId: null,
                learnedWordIds: [],
                latestVoiceWordId: null,
                voiceFileUrl: null,
                voiceFilePath: null,
                completionStatus: false,
                completionPercentage: 0,
              },
            ),

            speakWordHistoryRepo.delete({ userId, lessonId }),
          ],
        );

        // Bug 1: a reset starts a NEW completion attempt for this speak tab, so
        // the SPEAK +5 idempotency key `complete_speak:<user>:<speakId>:a<attempt>`
        // rolls over and the reward can be earned again on re-completion (still
        // exactly-once within the new attempt). The row is UPDATEd above (not
        // deleted), so this counter survives.
        await progressSpeakRepo.increment({ userId, lessonId }, 'attempt', 1);

        this.logger.log(
          `[ResetSpeakBackground] Done — ` +
            `contents=${contentIds.length}, ` +
            `evalDeleted=${deleteEvalResult.affected}, ` +
            `progressUpdated=${updateProgressResult.affected}, ` +
            `wordHistoryDeleted=${deleteWordHistoryResult.affected} ` +
            `userId=${userId}, lessonId=${lessonId}`,
        );
      });

      await this.cacheInvalidationService.invalidateSpeakOverview(userId, lessonId);
      const lessonBundle = await this.lessonBundleRepo.findOne({
        where: { speakId: lessonId },
        select: ['learningLessonId'],
      });
      await this.cacheInvalidationService.invalidateLearning(
        userId,
        lessonBundle?.learningLessonId ?? undefined,
      );

      this.logger.log(`[ResetSpeakBackground] Completed userId=${userId}, lessonId=${lessonId}`);
    } catch (error) {
      this.logger.error(
        `[ResetSpeakBackground] Failed userId=${userId}, lessonId=${lessonId}`,
        error,
      );
    }
  }
}
