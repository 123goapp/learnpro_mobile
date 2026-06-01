import { createHash } from 'crypto';
import { CACHE_PREFIX } from './cache.constants';
import { Level } from '../enums/level.enum';

export class CacheKeyRegistry {
  private static buildKey(...parts: string[]) {
    return [CACHE_PREFIX, ...parts].join(':');
  }

  private static normalizeQuery(query: object) {
    const entries = Object.entries(query as Record<string, unknown>).filter(
      ([, value]) =>
        value !== undefined &&
        value !== null &&
        value !== '' &&
        (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'),
    );
    const sorted = entries.sort(([a], [b]) => a.localeCompare(b));
    const normalized: Record<string, string | number | boolean> = {};
    for (const [key, value] of sorted) {
      normalized[key] = value as string | number | boolean;
    }
    return normalized;
  }

  private static hashQuery(query: object) {
    const normalized = CacheKeyRegistry.normalizeQuery(query);
    const payload = JSON.stringify(normalized);
    return createHash('sha1').update(payload).digest('hex');
  }

  private static hashText(text: string) {
    return createHash('sha1').update(text).digest('hex');
  }

  static characterList() {
    return CacheKeyRegistry.buildKey('character', 'list');
  }

  static characterListPattern() {
    return CacheKeyRegistry.buildKey('character', 'list', '*');
  }

  static characterDetail(characterId: string) {
    return CacheKeyRegistry.buildKey('character', 'detail', characterId);
  }

  static profileList<T extends object>(query: T) {
    return CacheKeyRegistry.buildKey('profile', 'list', CacheKeyRegistry.hashQuery(query));
  }

  static profileListPattern() {
    return CacheKeyRegistry.buildKey('profile', 'list', '*');
  }

  static profileDetail(profileId: string) {
    return CacheKeyRegistry.buildKey('profile', 'detail', profileId);
  }

  static profileDetailNullAble(userId: string) {
    return CacheKeyRegistry.buildKey('profile', 'detail', 'userId', userId);
  }

  static profileByUser(userId: string) {
    return CacheKeyRegistry.buildKey('profile', 'user', userId);
  }

  static profileByUserPattern(userId: string) {
    return CacheKeyRegistry.buildKey('profile', 'user', userId);
  }

  static surveyList<T extends object>(query: T) {
    return CacheKeyRegistry.buildKey('survey', 'list', CacheKeyRegistry.hashQuery(query));
  }

  static surveyListPattern() {
    return CacheKeyRegistry.buildKey('survey', 'list', '*');
  }

  static surveyDetail(surveyId: string) {
    return CacheKeyRegistry.buildKey('survey', 'detail', surveyId);
  }

  static surveyByUser(userId: string) {
    return CacheKeyRegistry.buildKey('survey', 'user', userId);
  }

  static surveyByUserNullAble(userId: string) {
    return CacheKeyRegistry.buildKey('survey', 'nullable', 'user', userId);
  }

  static feedbackList<T extends object>(query: T) {
    return CacheKeyRegistry.buildKey('feedback', 'list', CacheKeyRegistry.hashQuery(query));
  }

  static feedbackListPattern() {
    return CacheKeyRegistry.buildKey('feedback', 'list', '*');
  }

  static feedbackDetail(feedbackId: string) {
    return CacheKeyRegistry.buildKey('feedback', 'detail', feedbackId);
  }

  static reportList<T extends object>(query: T) {
    return CacheKeyRegistry.buildKey('report', 'list', CacheKeyRegistry.hashQuery(query));
  }

  static reportListPattern() {
    return CacheKeyRegistry.buildKey('report', 'list', '*');
  }

  static reportDetail(reportId: string) {
    return CacheKeyRegistry.buildKey('report', 'detail', reportId);
  }

  static userDetail(userId: string) {
    return CacheKeyRegistry.buildKey('user', 'detail', userId);
  }

  static userBalance(userId: string) {
    return CacheKeyRegistry.buildKey('user', 'balance', userId);
  }

  static userList<T extends object>(query: T) {
    return CacheKeyRegistry.buildKey('user', 'list', CacheKeyRegistry.hashQuery(query));
  }

  static userListPattern() {
    return CacheKeyRegistry.buildKey('user', 'list', '*');
  }

  static userOwnedCharacters(userId: string) {
    return CacheKeyRegistry.buildKey('user', userId, 'owned-characters');
  }

  static userSelectedCharacter(userId: string) {
    return CacheKeyRegistry.buildKey('user', userId, 'selected-character');
  }

  static userProfile(userId: string) {
    return CacheKeyRegistry.buildKey('user', userId, 'profile');
  }

  static userSurvey(userId: string) {
    return CacheKeyRegistry.buildKey('user', userId, 'survey');
  }

  static userFeedbacks(userId: string) {
    return CacheKeyRegistry.buildKey('user', userId, 'feedbacks');
  }

  static userReports(userId: string) {
    return CacheKeyRegistry.buildKey('user', userId, 'reports');
  }

  static userSessions(userId: string) {
    return CacheKeyRegistry.buildKey('user', userId, 'sessions');
  }

  static authDevice(deviceId: string) {
    return CacheKeyRegistry.buildKey('auth', 'device', deviceId);
  }

  static authDeviceUser(deviceId: string) {
    return CacheKeyRegistry.buildKey('auth', 'device-user', deviceId);
  }

  static deviceList<T extends object>(query: T) {
    return CacheKeyRegistry.buildKey('device', 'list', CacheKeyRegistry.hashQuery(query));
  }

  static deviceListPattern() {
    return CacheKeyRegistry.buildKey('device', 'list', '*');
  }

  static deviceDetail(id: string) {
    return CacheKeyRegistry.buildKey('device', 'detail', id);
  }

  static sessionList<T extends object>(query: T) {
    return CacheKeyRegistry.buildKey('session', 'list', CacheKeyRegistry.hashQuery(query));
  }

  static sessionListPattern() {
    return CacheKeyRegistry.buildKey('session', 'list', '*');
  }

  static sessionDetail(id: string) {
    return CacheKeyRegistry.buildKey('session', 'detail', id);
  }

  static learningList<T extends object>(query: T) {
    return CacheKeyRegistry.buildKey('learning', 'list', CacheKeyRegistry.hashQuery(query));
  }

  static learningListLength(level: Level) {
    return CacheKeyRegistry.buildKey('learning', 'list', 'length', level.toString());
  }

  static learningListPattern() {
    return CacheKeyRegistry.buildKey('learning', 'list', '*');
  }

  static learningStructureAll() {
    return CacheKeyRegistry.buildKey('learning', 'structure', 'all');
  }

  static learningStructurePattern() {
    return CacheKeyRegistry.buildKey('learning', 'structure', '*');
  }

  static learningLesson(id: number) {
    return CacheKeyRegistry.buildKey('learning', 'lesson', id.toString());
  }

  static learningUnitDetail(unitId: number) {
    return CacheKeyRegistry.buildKey('learning', 'unit', unitId.toString(), 'detail');
  }

  static learningUnitDetailPattern() {
    return CacheKeyRegistry.buildKey('learning', 'unit', '*', 'detail');
  }

  static learningResume(userId: string, lessonId: number) {
    return CacheKeyRegistry.buildKey('learning', 'resume', userId, lessonId.toString());
  }

  static roleplayResume(userId: string, lessonId: number) {
    return CacheKeyRegistry.buildKey('roleplay', 'resume', userId, lessonId.toString());
  }

  static supportConversationByUser(userId: string) {
    return CacheKeyRegistry.buildKey('support', 'conversation', 'user', userId);
  }

  static supportConversationMessages(conversationId: string, queryHash: string) {
    return CacheKeyRegistry.buildKey(
      'support',
      'conversation',
      conversationId,
      'messages',
      queryHash,
    );
  }

  static supportConversationMessagesPattern(conversationId: string) {
    return CacheKeyRegistry.buildKey('support', 'conversation', conversationId, 'messages', '*');
  }

  static supportConversationsAdminList<T extends object>(query: T) {
    return CacheKeyRegistry.buildKey(
      'support',
      'admin',
      'conversations',
      CacheKeyRegistry.hashQuery(query),
    );
  }

  static supportConversationsAdminListPattern() {
    return CacheKeyRegistry.buildKey('support', 'admin', 'conversations', '*');
  }

  static supportConversationByUserPattern(userId: string) {
    return CacheKeyRegistry.buildKey('support', 'conversation', 'user', userId);
  }

  static hashObject(query: object) {
    return CacheKeyRegistry.hashQuery(query);
  }

  static evaluationHistoryList<T extends object>(query: T) {
    return CacheKeyRegistry.buildKey('evaluation', 'history', CacheKeyRegistry.hashQuery(query));
  }

  static evaluationHistoryListPattern() {
    return CacheKeyRegistry.buildKey('evaluation', 'history', '*');
  }

  static evaluationHistoryDetail(id: string) {
    return CacheKeyRegistry.buildKey('evaluation', 'history', 'detail', id);
  }

  static evaluationLessonSummary(userId: string, lessonId: number) {
    return CacheKeyRegistry.buildKey('evaluation', 'summary', userId, lessonId.toString());
  }

  static lessonsBundleDetail(bundleId: number) {
    return CacheKeyRegistry.buildKey('lessons', 'bundle', bundleId.toString());
  }

  static lessonResultDemo(userId: string) {
    return CacheKeyRegistry.buildKey('lessons', 'result', 'demo', userId.toString());
  }

  static lessonResultLearning(userId: string, bundleId: number) {
    return CacheKeyRegistry.buildKey('lessons', 'result', 'learning', userId, bundleId.toString());
  }

  static lessonResultSpeak(userId: string, bundleId: number) {
    return CacheKeyRegistry.buildKey('lessons', 'result', 'speak', userId, bundleId.toString());
  }

  static lessonResultRoleplay(userId: string, bundleId: number) {
    return CacheKeyRegistry.buildKey('lessons', 'result', 'roleplay', userId, bundleId.toString());
  }

  static lessonResultOverall(userId: string, bundleId: number) {
    return CacheKeyRegistry.buildKey('lessons', 'result', 'overall', userId, bundleId.toString());
  }

  static lessonResultPattern(userId: string) {
    return CacheKeyRegistry.buildKey('lessons', 'result', '*', userId, '*');
  }

  static categoryRoleplayLivekit(): string {
    return CacheKeyRegistry.buildKey('category_roleplay_livekit', 'all');
  }

  static roleplayLivekit(): string {
    return CacheKeyRegistry.buildKey('roleplay_livekit', 'all');
  }

  static roleplayDetailLesson(lessonId: number): string {
    return CacheKeyRegistry.buildKey('roleplay_detail_lesson', lessonId.toString());
  }

  static roleplayAllRoleplaysByCatIds(): string {
    return CacheKeyRegistry.buildKey('roleplay_all_roleplays_by_cat_ids', 'all');
  }

  static roleplayGroupsSetences(roleplayId: number): string {
    return CacheKeyRegistry.buildKey('roleplay_groups_setences', roleplayId.toString());
  }

  static roleplayCustomList<T extends object>(query: T): string {
    return CacheKeyRegistry.buildKey(
      'roleplay',
      'custom',
      'list',
      CacheKeyRegistry.hashQuery(query),
    );
  }

  static roleplayCustomListPattern(): string {
    return CacheKeyRegistry.buildKey('roleplay', 'custom', 'list', '*');
  }

  static roleplayCustomDetail(roleplayId: number): string {
    return CacheKeyRegistry.buildKey('roleplay', 'custom', 'detail', roleplayId.toString());
  }

  static roleplayCustomDetailPattern(): string {
    return CacheKeyRegistry.buildKey('roleplay', 'custom', 'detail', '*');
  }

  static speakLanguage(): string {
    return CacheKeyRegistry.buildKey('speak_data', 'allLessons');
  }

  static speakList<T extends object>(query: T): string {
    return CacheKeyRegistry.buildKey('speak', 'list', CacheKeyRegistry.hashQuery(query));
  }

  static speakListPattern(): string {
    return CacheKeyRegistry.buildKey('speak', 'list', '*');
  }

  static speakDetail(lessonId: number): string {
    return CacheKeyRegistry.buildKey('speak', 'detail', lessonId.toString());
  }

  static speakDetailPattern(): string {
    return CacheKeyRegistry.buildKey('speak', 'detail', '*');
  }

  static speakWordDetail(lessonId: number, wordId: number): string {
    return CacheKeyRegistry.buildKey('speak', 'word', lessonId.toString(), wordId.toString());
  }

  static speakWordDetailPattern(lessonId: number): string {
    return CacheKeyRegistry.buildKey('speak', 'word', lessonId.toString(), '*');
  }

  static speakLessonDetail(language: string, level: number, idSpeak: number): string {
    return CacheKeyRegistry.buildKey('speak_data', language, level.toString(), idSpeak.toString());
  }

  static speakProgress(userId: string, lessonId: number): string {
    return CacheKeyRegistry.buildKey('speak_progress', userId, lessonId.toString());
  }

  static lessonHistorySummary(userId: string, lessonId: number): string {
    return CacheKeyRegistry.buildKey('lesson_history', userId, lessonId.toString());
  }

  static lessonHistoryList<T extends object>(query: T): string {
    const record = query as Record<string, unknown>;
    const userId = record.userId ?? 'unknown';
    return CacheKeyRegistry.buildKey(
      'lesson_history',
      'list',
      String(userId),
      CacheKeyRegistry.hashQuery(query),
    );
  }

  static lessonHistoryListPattern(userId: string): string {
    return CacheKeyRegistry.buildKey('lesson_history', 'list', userId, '*');
  }

  static analysisSentence(userId: string, text: string, nativeLanguage: string) {
    return CacheKeyRegistry.buildKey(
      'analysis',
      'sentence',
      userId,
      CacheKeyRegistry.hashText(text),
      nativeLanguage,
    );
  }

  static analysisWord(userId: string, text: string, nativeLanguage: string) {
    return CacheKeyRegistry.buildKey(
      'analysis',
      'word',
      userId,
      CacheKeyRegistry.hashText(text),
      nativeLanguage,
    );
  }

  static analysisHistoryList<T extends object>(query: T) {
    return CacheKeyRegistry.buildKey('analysis', 'history', CacheKeyRegistry.hashQuery(query));
  }

  static analysisHistoryListPattern() {
    return CacheKeyRegistry.buildKey('analysis', 'history', '*');
  }

  static analysisHistoryDetail(id: string) {
    return CacheKeyRegistry.buildKey('analysis', 'history', 'detail', id);
  }

  static folderList<T extends object>(query: T) {
    return CacheKeyRegistry.buildKey('folder', 'list', CacheKeyRegistry.hashQuery(query));
  }

  static folderListPattern() {
    return CacheKeyRegistry.buildKey('folder', 'list', '*');
  }

  static folderDetail(id: string) {
    return CacheKeyRegistry.buildKey('folder', 'detail', id);
  }

  static folderItems<T extends object>(folderId: string, query: T) {
    return CacheKeyRegistry.buildKey(
      'folder',
      'items',
      folderId,
      CacheKeyRegistry.hashQuery(query),
    );
  }

  static folderItemsPattern(folderId: string) {
    return CacheKeyRegistry.buildKey('folder', 'items', folderId, '*');
  }

  static folderItemDedupe(folderId: string, type: string, normalizedText: string) {
    return CacheKeyRegistry.buildKey(
      'folder',
      'item',
      'dedupe',
      folderId,
      type,
      CacheKeyRegistry.hashText(normalizedText),
    );
  }

  static folderItemDedupePattern(folderId: string) {
    return CacheKeyRegistry.buildKey('folder', 'item', 'dedupe', folderId, '*');
  }

  static freetalkList<T extends object>(userId: string, type: string, query: T) {
    return CacheKeyRegistry.buildKey(
      'freetalk',
      'list',
      userId,
      type,
      CacheKeyRegistry.hashQuery(query),
    );
  }

  static freetalkListTypePattern(userId: string, type: string) {
    return CacheKeyRegistry.buildKey('freetalk', 'list', userId, type, '*');
  }

  static freetalkListPattern(userId: string) {
    return CacheKeyRegistry.buildKey('freetalk', 'list', userId, '*', '*');
  }

  static freetalkLegacyListPattern(userId: string) {
    return CacheKeyRegistry.buildKey('freetalk', 'list', userId, '*');
  }

  static freetalkDetail(conversationId: number) {
    return CacheKeyRegistry.buildKey('freetalk', 'detail', conversationId.toString());
  }

  static freetalkMessages<T extends object>(conversationId: number, query: T) {
    return CacheKeyRegistry.buildKey(
      'freetalk',
      'messages',
      conversationId.toString(),
      CacheKeyRegistry.hashQuery(query),
    );
  }

  static freetalkMessagesPattern(conversationId: number) {
    return CacheKeyRegistry.buildKey('freetalk', 'messages', conversationId.toString(), '*');
  }

  static freetalkSummaryInitial(conversationId: number) {
    return CacheKeyRegistry.buildKey('freetalk', 'summary', 'initial', conversationId.toString());
  }

  static freetalkSummaryLatest(conversationId: number) {
    return CacheKeyRegistry.buildKey('freetalk', 'summary', 'latest', conversationId.toString());
  }

  static extractLessonContent(lessonId: number) {
    return CacheKeyRegistry.buildKey('extract_lesson_content', lessonId.toString());
  }

  static filteredStepsLessonContent(lessonId: number): string {
    return CacheKeyRegistry.buildKey('filter_steps_lesson_content', lessonId.toString());
  }

  static builderPromptLessonOverview(lessonId: number): string {
    return CacheKeyRegistry.buildKey(`builder_prompt_lesson_overview`, lessonId.toString());
  }

  static user(userId: string) {
    return CacheKeyRegistry.buildKey(`user`, userId);
  }

  static steps(stepIds: number[]) {
    return CacheKeyRegistry.buildKey('steps', stepIds.toString());
  }

  static step(stepId: number) {
    return CacheKeyRegistry.buildKey('step', stepId.toString());
  }

  static stepsInLesson(lessonId: number) {
    return CacheKeyRegistry.buildKey('steps', 'lesson', lessonId.toString());
  }

  static lesson(lessonId: number) {
    return CacheKeyRegistry.buildKey('lesson', lessonId.toString());
  }

  static lessonWithCondition(lessonId: number) {
    return CacheKeyRegistry.buildKey('lesson', 'condition', lessonId.toString());
  }

  static stepContent(stepId: number, language: string) {
    return CacheKeyRegistry.buildKey('step_content', stepId.toString(), language);
  }

  static stepContentPattern(stepId: number) {
    return CacheKeyRegistry.buildKey('step_content', stepId.toString(), '*');
  }

  static blockStructure(blockId: number) {
    return CacheKeyRegistry.buildKey('block', 'structure', blockId.toString());
  }

  static lessonStructure(lessonId: number) {
    return CacheKeyRegistry.buildKey('lesson', 'structure', lessonId.toString());
  }

  static lessonStructureDefault() {
    return CacheKeyRegistry.buildKey('lesson', 'structure', 'default');
  }

  static lessonMode() {
    return CacheKeyRegistry.buildKey('lesson', 'mode');
  }

  static attempt(progressId: number, stepId: number) {
    return CacheKeyRegistry.buildKey('attempts', progressId.toString(), stepId.toString());
  }

  static attemptPattern(progressId: number) {
    return CacheKeyRegistry.buildKey('attempts', progressId.toString(), '*');
  }

  static conversationAttempt(lessonId: number, userId: string, type: string) {
    return CacheKeyRegistry.buildKey('conversation_attempts', userId, lessonId.toString(), type);
  }

  static conversationAttemptPattern(lessonId: number, userId: string) {
    return CacheKeyRegistry.buildKey('conversation_attempts', userId, lessonId.toString(), '*');
  }

  static vocabularyAttempt(lessonId: number, userId: string, type: string, word: string) {
    return CacheKeyRegistry.buildKey(
      'vocabulary_attempts',
      userId,
      lessonId.toString(),
      type,
      word,
    );
  }

  static vocabularyAttemptPattern(lessonId: number, userId: string) {
    return CacheKeyRegistry.buildKey('vocabulary_attempts', userId, lessonId.toString(), '*');
  }

  static stepStatus(progressId: number, userId: string, lessonId: number, stepId: number) {
    return CacheKeyRegistry.buildKey(
      'status',
      progressId.toString(),
      userId,
      lessonId.toString(),
      stepId.toString(),
    );
  }

  static stepHistory(progressId: number, stepId: number) {
    return CacheKeyRegistry.buildKey('history', progressId.toString(), stepId.toString());
  }

  static lessonWordsOrStructure(lessonId: number) {
    return CacheKeyRegistry.buildKey('words', 'structure', 'lesson', lessonId.toString());
  }

  static userIntent(lessonId: number, userId: string) {
    return CacheKeyRegistry.buildKey(
      'user',
      'intent',
      'lesson',
      lessonId.toString(),
      'user',
      userId,
    );
  }

  static pendingCorrectness(lessonId: number, userId: string, stepId: number) {
    return CacheKeyRegistry.buildKey(
      'pending_correctness',
      lessonId.toString(),
      userId,
      stepId.toString(),
    );
  }

  static aiResponse(lessonId: number, userId: string, stepId: number) {
    return CacheKeyRegistry.buildKey('ai_response', lessonId.toString(), userId, stepId.toString());
  }

  static progressEvaluation(userId: string) {
    return CacheKeyRegistry.buildKey('progress', 'evaluation', userId);
  }

  static progressPathEvaluation(userId: string) {
    return CacheKeyRegistry.buildKey('progress', 'path', userId);
  }
}
