import crypto from 'crypto';

export function makeCacheKey(prefix: string, payload: unknown) {
  const str = prefix + '|' + JSON.stringify(payload || {});
  return crypto.createHash('sha256').update(str).digest('hex');
}
