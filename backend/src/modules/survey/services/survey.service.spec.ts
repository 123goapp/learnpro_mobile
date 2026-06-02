import { SurveyService } from './survey.service';
import { Profile } from '../../profile/entities/profile.entity';
import { Survey } from '../entities/survey.entity';

/**
 * Regression: changing native language in Profile must persist BOTH the display
 * name (`nativeLanguage`) AND the ISO code (`nativeLanguageCode`). Previously
 * the code was dropped (no column / not in pickProfileFields), so a profile
 * reload reset the FE to nil → translate fell back to "en". See CLAUDE.md §6.
 */
describe('SurveyService.update — nativeLanguageCode persistence', () => {
  let savedProfile: any;
  const surveyRepository = { findOne: jest.fn(), create: jest.fn((v) => v), save: jest.fn((v) => v) };
  const userRepository = { findOne: jest.fn() };
  const profileRepository = {
    findOne: jest.fn(),
    create: jest.fn((v) => v),
    save: jest.fn((v: any) => {
      savedProfile = v;
      return v;
    }),
  };
  const cacheService = {};
  const cacheInvalidation = { invalidateProfile: jest.fn(), invalidateSurvey: jest.fn() };
  const userService = { getCombinedProfileSurveyByUser: jest.fn() };
  const settingsPlanService = {};
  const learningService = {};
  const folderService = { createDefaultFolders: jest.fn() };

  const service = new SurveyService(
    surveyRepository as unknown as any,
    userRepository as unknown as any,
    profileRepository as unknown as any,
    cacheService as unknown as any,
    cacheInvalidation as unknown as any,
    userService as unknown as any,
    settingsPlanService as unknown as any,
    learningService as unknown as any,
    folderService as unknown as any,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    savedProfile = undefined;
    profileRepository.save.mockImplementation((v: any) => {
      savedProfile = v;
      return v;
    });
    surveyRepository.findOne.mockResolvedValue({ id: 's1', userId: 'u1' } as Survey);
    profileRepository.findOne.mockResolvedValue({
      id: 'p1',
      userId: 'u1',
      nativeLanguage: 'English',
      nativeLanguageCode: 'en',
    } as Profile);
    userService.getCombinedProfileSurveyByUser.mockResolvedValue({ profile: {}, survey: {} });
  });

  it('persists nativeLanguageCode onto the profile when provided', async () => {
    await service.update('u1', {
      nativeLanguage: 'Vietnamese',
      nativeLanguageCode: 'vi',
    } as any);

    expect(profileRepository.save).toHaveBeenCalled();
    expect(savedProfile.nativeLanguage).toBe('Vietnamese');
    expect(savedProfile.nativeLanguageCode).toBe('vi');
  });

  it('preserves the existing code when the payload omits nativeLanguageCode', async () => {
    await service.update('u1', { nativeLanguage: 'English' } as any);

    // pickProfileFields must NOT clobber the stored code with undefined.
    expect(savedProfile.nativeLanguageCode).toBe('en');
  });
});
