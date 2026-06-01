import { CacheGroup } from './cache-groups.enum';

export class CacheTtlRegistry {
  static readonly GROUP_TTLS: Record<CacheGroup, number> = {
    [CacheGroup.HOT_SHORT]: 30,
    [CacheGroup.STANDARD_SHORT]: 60,
    [CacheGroup.STANDARD_MEDIUM]: 180,
    [CacheGroup.STABLE_MEDIUM]: 300,
    [CacheGroup.STABLE_LONG]: 900,
    [CacheGroup.USER_CONTEXT_SHORT]: 60,
    [CacheGroup.CATALOG_MEDIUM]: 300,
    [CacheGroup.HISTORY_SHORT]: 60,
    [CacheGroup.RESUME_SHORT]: 20,
    [CacheGroup.EVALUATION_SHORT]: 60,
    [CacheGroup.PROFILE_SHORT]: 60,
    [CacheGroup.LESSON_SUMMARY_SHORT]: 60,
  };

  static ttl(group: CacheGroup): number {
    return CacheTtlRegistry.GROUP_TTLS[group];
  }

  static characterList(): number {
    return CacheTtlRegistry.ttl(CacheGroup.CATALOG_MEDIUM);
  }

  static characterDetail(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STABLE_MEDIUM);
  }

  static userDetail(): number {
    return CacheTtlRegistry.ttl(CacheGroup.USER_CONTEXT_SHORT);
  }

  static userBalance(): number {
    return CacheTtlRegistry.ttl(CacheGroup.USER_CONTEXT_SHORT);
  }

  static userList(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STANDARD_SHORT);
  }

  static profile(): number {
    return CacheTtlRegistry.ttl(CacheGroup.USER_CONTEXT_SHORT);
  }

  static survey(): number {
    return CacheTtlRegistry.ttl(CacheGroup.USER_CONTEXT_SHORT);
  }

  static feedbackList(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STANDARD_SHORT);
  }

  static reportList(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STANDARD_SHORT);
  }

  static userSessions(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STANDARD_SHORT);
  }

  static authDeviceLookup(): number {
    return CacheTtlRegistry.ttl(CacheGroup.HOT_SHORT);
  }

  static deviceList(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STANDARD_SHORT);
  }

  static deviceDetail(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STANDARD_MEDIUM);
  }

  static sessionList(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STANDARD_SHORT);
  }

  static sessionDetail(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STANDARD_MEDIUM);
  }

  static learningList(): number {
    return CacheTtlRegistry.ttl(CacheGroup.CATALOG_MEDIUM);
  }

  static learningLesson(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STABLE_MEDIUM);
  }

  static learningUnitDetail(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STABLE_MEDIUM);
  }

  static learningResume(): number {
    return CacheTtlRegistry.ttl(CacheGroup.RESUME_SHORT);
  }

  static evaluationHistory(): number {
    return CacheTtlRegistry.ttl(CacheGroup.EVALUATION_SHORT);
  }

  static evaluationSummary(): number {
    return CacheTtlRegistry.ttl(CacheGroup.EVALUATION_SHORT);
  }

  static lessonResult(): number {
    return CacheTtlRegistry.ttl(CacheGroup.LESSON_SUMMARY_SHORT);
  }

  static speakList(): number {
    return CacheTtlRegistry.ttl(CacheGroup.CATALOG_MEDIUM);
  }

  static speakDetail(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STABLE_MEDIUM);
  }

  static roleplayList(): number {
    return CacheTtlRegistry.ttl(CacheGroup.CATALOG_MEDIUM);
  }

  static roleplayDetail(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STABLE_MEDIUM);
  }

  static roleplayCustomList(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STANDARD_SHORT);
  }

  static roleplayCustomDetail(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STABLE_MEDIUM);
  }

  static historyList(): number {
    return CacheTtlRegistry.ttl(CacheGroup.HISTORY_SHORT);
  }

  static analysisResult(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STABLE_MEDIUM);
  }

  static analysisHistory(): number {
    return CacheTtlRegistry.ttl(CacheGroup.HISTORY_SHORT);
  }

  static folderList(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STANDARD_SHORT);
  }

  static folderDetail(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STABLE_MEDIUM);
  }

  static folderItems(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STANDARD_SHORT);
  }

  static folderItemDedupe(): number {
    return CacheTtlRegistry.ttl(CacheGroup.HOT_SHORT);
  }

  static freetalkList(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STANDARD_SHORT);
  }

  static freetalkDetail(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STABLE_MEDIUM);
  }

  static freetalkMessages(): number {
    return CacheTtlRegistry.ttl(CacheGroup.HISTORY_SHORT);
  }

  static freetalkSummaryInitial(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STABLE_MEDIUM);
  }

  static freetalkSummaryLatest(): number {
    return CacheTtlRegistry.ttl(CacheGroup.STANDARD_MEDIUM);
  }
}
