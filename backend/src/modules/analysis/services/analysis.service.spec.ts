import { AnalysisService } from './analysis.service';
import { AnalysisHistory } from '../entities/analysis-history.entity';
import { User } from '../../user/entities/user.entity';
import { AnalysisType } from '../../../common/enums/analysis-type.enum';
import { BadRequestException } from '@nestjs/common';

describe('AnalysisService', () => {
  const historyRepo = {
    findOne: jest.fn(),
    save: jest.fn(),
    create: jest.fn((v) => v),
  };
  const folderRepo = { findOne: jest.fn(), manager: { transaction: jest.fn() } };
  const folderItemRepo = { findOne: jest.fn(), find: jest.fn(), create: jest.fn((v) => v) };
  const userRepo = { findOne: jest.fn() };
  const profileRepo = { findOne: jest.fn() };
  const cacheService = { get: jest.fn(), set: jest.fn(), remember: jest.fn() };
  const cacheInvalidation = { invalidateAnalysisHistory: jest.fn(), invalidateFolder: jest.fn() };
  const openaiService = { callPrompt: jest.fn() };

  const service = new AnalysisService(
    historyRepo as unknown as any,
    folderRepo as unknown as any,
    folderItemRepo as unknown as any,
    userRepo as unknown as any,
    profileRepo as unknown as any,
    cacheService as unknown as any,
    cacheInvalidation as unknown as any,
    openaiService as unknown as any,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    profileRepo.findOne.mockResolvedValue(null);
    userRepo.findOne.mockResolvedValue({ nativeLanguage: 'Vietnamese' } as User);
  });

  it('reuses cache for word analysis', async () => {
    cacheService.get.mockResolvedValue({
      result: { word: 'apple', meaning: 'quả táo', example: 'I eat an apple.', ipa: '/ˈæp.əl/' },
      historyId: 'h1',
    });
    const res = await service.analyzeWord({ userId: 'u1', text: 'apple' });
    expect(res.data.source).toBe('cache');
    expect(openaiService.callPrompt).not.toHaveBeenCalled();
  });

  it('rejects non-English word', async () => {
    await expect(service.analyzeWord({ userId: 'u1', text: 'xin chào' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('reuses history for sentence analysis', async () => {
    historyRepo.findOne.mockResolvedValue({
      id: 'h2',
      analysisType: AnalysisType.SENTENCE,
      result: { items: [{ sentence: 'Hello.', meaning: 'Xin chào.' }] },
    } as AnalysisHistory);
    const res = await service.analyzeSentence({ userId: 'u1', text: 'Hello.' });
    expect(res.data.source).toBe('history');
    expect(openaiService.callPrompt).not.toHaveBeenCalled();
  });
});
