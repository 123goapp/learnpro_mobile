import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AzurePronunciationService } from '@modules/azure-pronunciation/services/azure-pronunciation.service';
import { CacheInvalidationService } from 'src/common/cache/cache-invalidation.service';
import { Level } from 'src/common/enums/level.enum';
import { Profile } from '@modules/profile/entities/profile.entity';
import { EvaluationHistory } from '../entities/evalution-history-folder.entity';
import { LessonEvaluationSummary } from '../entities/lesson-evaluation-summary.entity';
import { UserEvaluationSummary } from '../entities/user-evaluation-summary.entity';
import { EvaluationService } from './evaluation.service';
import { LearningStepTypeEnum } from '../const/evaluation.const';

describe('EvaluationService', () => {
  const azureRaw = {
    RecognitionStatus: 'Success',
    NBest: [
      {
        PronScore: 80,
        FluencyScore: 85,
        ProsodyScore: 90,
        AccuracyScore: 75,
        CompletenessScore: 70,
        Display: 'hello world',
      },
    ],
  };

  const file = {
    buffer: Buffer.from('audio'),
    originalname: 'audio.wav',
  } as Express.Multer.File;

  const historyRepo = {
    create: jest.fn((x) => x),
    save: jest.fn(async (x) => ({ ...x, id: 'history_1' })),
    findOne: jest.fn(async () => null),
    createQueryBuilder: jest.fn(),
  };

  const summaryRepo = {
    findOne: jest.fn(async () => null),
    save: jest.fn(async (x) => x),
    create: jest.fn((x) => x),
  };

  const userSummaryRepo = {
    findOne: jest.fn(async () => null),
    save: jest.fn(async (x) => x),
    create: jest.fn((x) => x),
  };

  const profileRepo = {
    findOne: jest.fn(async () => ({ id: 'profile_1', userId: 'user_1', level: Level.B1 })),
    save: jest.fn(async (x) => x),
  };

  const azureService = {
    assess: jest.fn(async () => ({ raw: azureRaw })),
  };

  const cacheInvalidation = {
    invalidateProfile: jest.fn(async () => undefined),
    invalidateUserAggregates: jest.fn(async () => undefined),
  };

  let service: EvaluationService;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        EvaluationService,
        { provide: getRepositoryToken(EvaluationHistory), useValue: historyRepo },
        { provide: getRepositoryToken(LessonEvaluationSummary), useValue: summaryRepo },
        { provide: getRepositoryToken(UserEvaluationSummary), useValue: userSummaryRepo },
        { provide: getRepositoryToken(Profile), useValue: profileRepo },
        { provide: AzurePronunciationService, useValue: azureService },
        { provide: CacheInvalidationService, useValue: cacheInvalidation },
      ],
    }).compile();

    service = moduleRef.get(EvaluationService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('calculates vocabulary accuracy for learning', async () => {
    const res = await service.assessLearning(
      {
        userId: 'user_1',
        lessonId: 1,
        stepType: LearningStepTypeEnum.VOCABULARY,
        correctFirstTry: 3,
        totalItems: 5,
      },
      file,
    );

    const score = (res.data.evaluationResult as any).vocab_accuracy;
    expect(score).toBe(60);
  });

  it('calculates grammar score for learning', async () => {
    const res = await service.assessLearning(
      {
        userId: 'user_1',
        lessonId: 1,
        stepType: LearningStepTypeEnum.GRAMMAR,
        fillBlankScore: 80,
        ownExampleScore: 90,
      },
      file,
    );

    const score = (res.data.evaluationResult as any).grammar_tab1_score;
    expect(score).toBe(85);
  });

  it('calculates completion rate for blank step', async () => {
    const res = await service.assessLearning(
      {
        userId: 'user_1',
        lessonId: 1,
        stepType: LearningStepTypeEnum.BLANK,
        completedSteps: 2,
      },
      file,
    );

    const rate = (res.data.evaluationResult as any).completion_rate;
    expect(rate).toBeCloseTo(2 / 3);
  });
});
