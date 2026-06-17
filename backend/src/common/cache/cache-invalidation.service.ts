import { Injectable } from '@nestjs/common';
import { CacheService } from './cache.service';
import { CacheKeyRegistry } from './cache-key.registry';

@Injectable()
export class CacheInvalidationService {
  constructor(private readonly cacheService: CacheService) {}

  async invalidateCharacterCatalog(characterId?: string) {
    await Promise.all([
      characterId
        ? this.cacheService.del(CacheKeyRegistry.characterDetail(characterId))
        : Promise.resolve(),
      this.cacheService.del(CacheKeyRegistry.characterList()),
      this.cacheService.delByPattern(CacheKeyRegistry.characterListPattern()),
    ]);
  }

  async invalidateUserAggregates(userId: string) {
    await Promise.all([
      this.cacheService.del(CacheKeyRegistry.userDetail(userId)),
      this.cacheService.del(CacheKeyRegistry.userBalance(userId)),
      this.cacheService.del(CacheKeyRegistry.progressEvaluation(userId)),
      this.cacheService.del(CacheKeyRegistry.progressPathEvaluation(userId)),
      this.cacheService.delByPattern(CacheKeyRegistry.userListPattern()),
      this.cacheService.del(CacheKeyRegistry.userProfile(userId)),
      this.cacheService.del(CacheKeyRegistry.profileByUser(userId)),
      this.cacheService.del(CacheKeyRegistry.userSurvey(userId)),
      this.cacheService.del(CacheKeyRegistry.userOwnedCharacters(userId)),
      this.cacheService.del(CacheKeyRegistry.userSelectedCharacter(userId)),
      this.cacheService.del(CacheKeyRegistry.userFeedbacks(userId)),
      this.cacheService.del(CacheKeyRegistry.userReports(userId)),
      this.cacheService.del(CacheKeyRegistry.userSessions(userId)),
    ]);
  }

  async invalidateProfile(profileId: string, userId: string) {
    await Promise.all([
      this.cacheService.del(CacheKeyRegistry.profileDetail(profileId)),
      this.cacheService.del(CacheKeyRegistry.profileByUser(userId)),
      this.cacheService.del(CacheKeyRegistry.progressEvaluation(userId)),
      this.cacheService.del(CacheKeyRegistry.progressPathEvaluation(userId)),
      this.cacheService.del(CacheKeyRegistry.profileByUserPattern(userId)),
      this.cacheService.del(CacheKeyRegistry.userProfile(userId)),
      this.cacheService.del(CacheKeyRegistry.userSurvey(userId)),
      this.cacheService.del(CacheKeyRegistry.userDetail(userId)),
      this.cacheService.delByPattern(CacheKeyRegistry.profileListPattern()),
      // 2026-06-14: màn Speak (Bottombar) scope thống kê theo `profile.level`
      // nhưng cache theo query (KHÔNG theo level) → đổi level phải xoá để
      // Tổng/Đã hoàn thành/Còn lại tính lại theo level mới.
      this.cacheService.delByPattern(CacheKeyRegistry.speakListPattern()),
    ]);
  }

  async invalidateSurvey(surveyId: string, userId: string) {
    await Promise.all([
      this.cacheService.del(CacheKeyRegistry.surveyDetail(surveyId)),
      this.cacheService.del(CacheKeyRegistry.surveyByUser(userId)),
      this.cacheService.del(CacheKeyRegistry.userSurvey(userId)),
      this.cacheService.del(CacheKeyRegistry.profileByUserPattern(userId)),
      this.cacheService.del(CacheKeyRegistry.userDetail(userId)),
      this.cacheService.delByPattern(CacheKeyRegistry.surveyListPattern()),
    ]);
  }

  async invalidateFeedback(feedbackId: string, userId: string) {
    await Promise.all([
      this.cacheService.del(CacheKeyRegistry.feedbackDetail(feedbackId)),
      this.cacheService.del(CacheKeyRegistry.userFeedbacks(userId)),
      this.cacheService.del(CacheKeyRegistry.userDetail(userId)),
      this.cacheService.delByPattern(CacheKeyRegistry.feedbackListPattern()),
    ]);
  }

  async invalidateReport(reportId: string, userId: string) {
    await Promise.all([
      this.cacheService.del(CacheKeyRegistry.reportDetail(reportId)),
      this.cacheService.del(CacheKeyRegistry.userReports(userId)),
      this.cacheService.del(CacheKeyRegistry.userDetail(userId)),
      this.cacheService.delByPattern(CacheKeyRegistry.reportListPattern()),
    ]);
  }

  async invalidateUserSessions(userId: string) {
    await this.cacheService.del(CacheKeyRegistry.userSessions(userId));
  }

  async invalidateDevice(deviceId?: string) {
    await Promise.all([
      deviceId ? this.cacheService.del(CacheKeyRegistry.deviceDetail(deviceId)) : Promise.resolve(),
      this.cacheService.delByPattern(CacheKeyRegistry.deviceListPattern()),
    ]);
  }

  async invalidateSession(sessionId?: string) {
    await Promise.all([
      sessionId
        ? this.cacheService.del(CacheKeyRegistry.sessionDetail(sessionId))
        : Promise.resolve(),
      this.cacheService.delByPattern(CacheKeyRegistry.sessionListPattern()),
    ]);
  }

  async invalidateAuthDevice(deviceId: string) {
    await Promise.all([
      this.cacheService.del(CacheKeyRegistry.authDevice(deviceId)),
      this.cacheService.del(CacheKeyRegistry.authDeviceUser(deviceId)),
    ]);
  }

  async invalidateLessonHistory(userId: string, lessonId?: number) {
    await Promise.all([
      this.cacheService.del(CacheKeyRegistry.progressEvaluation(userId)),
      this.cacheService.del(CacheKeyRegistry.progressPathEvaluation(userId)),
      lessonId
        ? this.cacheService.del(CacheKeyRegistry.lessonHistorySummary(userId, lessonId))
        : Promise.resolve(),
      this.cacheService.delByPattern(CacheKeyRegistry.lessonHistoryListPattern(userId)),
    ]);
  }

  async invalidateSpeakProgress(userId: string, lessonId: number) {
    await this.cacheService.del(CacheKeyRegistry.speakProgress(userId, lessonId));
  }

  async invalidateSpeakOverview(userId: string, lessonId?: number) {
    await Promise.all([
      this.cacheService.delByPattern(CacheKeyRegistry.speakListPattern()),
      lessonId ? this.cacheService.del(CacheKeyRegistry.speakDetail(lessonId)) : Promise.resolve(),
      this.cacheService.delByPattern(CacheKeyRegistry.speakDetailPattern()),
      lessonId
        ? this.cacheService.delByPattern(CacheKeyRegistry.speakWordDetailPattern(lessonId))
        : Promise.resolve(),
    ]);
  }

  async invalidateLearning(userId: string, lessonId?: number) {
    await Promise.all([
      lessonId
        ? this.cacheService.del(CacheKeyRegistry.learningLesson(lessonId))
        : Promise.resolve(),
      lessonId
        ? this.cacheService.del(CacheKeyRegistry.learningResume(userId, lessonId))
        : Promise.resolve(),
      this.cacheService.delByPattern(CacheKeyRegistry.learningListPattern()),
      this.cacheService.delByPattern(CacheKeyRegistry.learningStructurePattern()),
    ]);
  }

  async invalidateLearningUnitDetail(unitId?: number) {
    await Promise.all([
      typeof unitId === 'number'
        ? this.cacheService.del(CacheKeyRegistry.learningUnitDetail(unitId))
        : Promise.resolve(),
      this.cacheService.delByPattern(CacheKeyRegistry.learningUnitDetailPattern()),
    ]);
  }

  async invalidateFolder(folderId: string, userId: string) {
    await Promise.all([
      this.cacheService.del(CacheKeyRegistry.folderDetail(folderId)),
      this.cacheService.delByPattern(CacheKeyRegistry.folderListPattern()),
      this.cacheService.delByPattern(CacheKeyRegistry.folderItemsPattern(folderId)),
      this.cacheService.delByPattern(CacheKeyRegistry.folderItemDedupePattern(folderId)),
      this.cacheService.del(CacheKeyRegistry.userDetail(userId)),
    ]);
  }

  async invalidateFolderItems(folderId: string) {
    await Promise.all([
      this.cacheService.delByPattern(CacheKeyRegistry.folderItemsPattern(folderId)),
      this.cacheService.delByPattern(CacheKeyRegistry.folderItemDedupePattern(folderId)),
    ]);
  }

  async invalidateAnalysisHistory(userId?: string) {
    await this.cacheService.delByPattern(CacheKeyRegistry.analysisHistoryListPattern());
    if (userId) {
      await this.cacheService.del(CacheKeyRegistry.userDetail(userId));
    }
  }

  async invalidateEvaluation(userId: string, lessonId?: number) {
    await Promise.all([
      this.cacheService.del(CacheKeyRegistry.progressEvaluation(userId)),
      this.cacheService.del(CacheKeyRegistry.progressPathEvaluation(userId)),
      lessonId
        ? this.cacheService.del(CacheKeyRegistry.evaluationLessonSummary(userId, lessonId))
        : Promise.resolve(),
      this.cacheService.delByPattern(CacheKeyRegistry.evaluationHistoryListPattern()),
    ]);
  }

  async invalidateProgressEvaluation(userId: string) {
    await Promise.all([
      this.cacheService.del(CacheKeyRegistry.progressEvaluation(userId)),
      this.cacheService.del(CacheKeyRegistry.progressPathEvaluation(userId)),
    ]);
  }

  async invalidateLessonResults(userId: string, bundleId: number) {
    await this.cacheService.delMany([
      CacheKeyRegistry.lessonResultLearning(userId, bundleId),
      CacheKeyRegistry.lessonResultSpeak(userId, bundleId),
      CacheKeyRegistry.lessonResultRoleplay(userId, bundleId),
      CacheKeyRegistry.lessonResultOverall(userId, bundleId),
    ]);
  }

  async invalidateLessonResultsByUser(userId: string) {
    await this.cacheService.delByPattern(CacheKeyRegistry.lessonResultPattern(userId));
  }

  async invalidateRoleplayCustom(userId: string, roleplayId?: number) {
    await Promise.all([
      this.cacheService.delByPattern(CacheKeyRegistry.roleplayCustomListPattern()),
      roleplayId
        ? this.cacheService.del(CacheKeyRegistry.roleplayCustomDetail(roleplayId))
        : Promise.resolve(),
    ]);
    if (userId) {
      await this.cacheService.del(CacheKeyRegistry.userDetail(userId));
    }
  }

  async invalidateFreetalk(userId: string, conversationId?: number, type?: string) {
    await Promise.all([
      conversationId
        ? this.cacheService.del(CacheKeyRegistry.freetalkDetail(conversationId))
        : Promise.resolve(),
      conversationId
        ? this.cacheService.delByPattern(CacheKeyRegistry.freetalkMessagesPattern(conversationId))
        : Promise.resolve(),
      conversationId
        ? this.cacheService.del(CacheKeyRegistry.freetalkSummaryInitial(conversationId))
        : Promise.resolve(),
      conversationId
        ? this.cacheService.del(CacheKeyRegistry.freetalkSummaryLatest(conversationId))
        : Promise.resolve(),
      type
        ? this.cacheService.delByPattern(CacheKeyRegistry.freetalkListTypePattern(userId, type))
        : this.cacheService.delByPattern(CacheKeyRegistry.freetalkListPattern(userId)),
      this.cacheService.delByPattern(CacheKeyRegistry.freetalkLegacyListPattern(userId)),
    ]);
  }

  async invalidateSupportChat(userId: string, conversationId?: string) {
    await Promise.all([
      this.cacheService.del(CacheKeyRegistry.supportConversationByUser(userId)),
      this.cacheService.delByPattern(CacheKeyRegistry.supportConversationsAdminListPattern()),
      conversationId
        ? this.cacheService.delByPattern(
            CacheKeyRegistry.supportConversationMessagesPattern(conversationId),
          )
        : Promise.resolve(),
    ]);
  }
}
