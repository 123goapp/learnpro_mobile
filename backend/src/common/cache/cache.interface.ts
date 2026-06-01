export interface CacheStore {
  get<T>(key: string): Promise<T | null>;
  getMany<T>(keys: string[]): Promise<(T | null)[]>;
  set<T>(key: string, value: T, ttlSeconds?: number): Promise<void>;
  setMany<T>(entries: Array<{ key: string; value: T; ttlSeconds?: number }>): Promise<void>;
  del(key: string): Promise<void>;
  delMany(keys: string[]): Promise<void>;
  delByPattern(pattern: string): Promise<void>;
  remember<T>(key: string, ttlSeconds: number, resolver: () => Promise<T>): Promise<T>;
  rememberWithLock<T>(
    key: string,
    ttlSeconds: number,
    lockTtlSeconds: number,
    resolver: () => Promise<T>,
  ): Promise<T>;
}
