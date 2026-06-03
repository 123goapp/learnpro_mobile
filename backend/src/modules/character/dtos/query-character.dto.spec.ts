/**
 * Regression lock for the 2026-06-03 "Tutor list only shows 10/20" fix.
 *
 * The Tutor (character) list is a small, fully-shown catalog on FE. The GLOBAL
 * pagination default (PAGINATION_DEFAULT_LIMIT = 10) made GET /characters return
 * only page 1 (10 of 20), so the FE never showed the full roster. Fix:
 * QueryCharacterDto overrides the default `limit` to PAGINATION_MAX_LIMIT for
 * THIS endpoint only, while still honoring an explicit client `?limit=`.
 *
 * These locks fail if a future refactor drops the override (reverting to 10) or
 * silently changes the global default to satisfy this endpoint.
 */
import { plainToInstance } from 'class-transformer';
import { QueryCharacterDto } from './query-character.dto';
import {
  PAGINATION_DEFAULT_LIMIT,
  PAGINATION_MAX_LIMIT,
} from '../../../common/constants/pagination.constant';

describe('QueryCharacterDto — default limit override (2026-06-03)', () => {
  it('defaults limit to PAGINATION_MAX_LIMIT (not the global default of 10)', () => {
    const dto = plainToInstance(QueryCharacterDto, {});
    expect(dto.limit).toBe(PAGINATION_MAX_LIMIT);
    // Guard against the override silently collapsing back to the global default.
    expect(dto.limit).not.toBe(PAGINATION_DEFAULT_LIMIT);
  });

  it('still honors an explicit client limit', () => {
    const dto = plainToInstance(QueryCharacterDto, { limit: '5' });
    expect(dto.limit).toBe(5);
  });

  it('does not mutate the global default', () => {
    expect(PAGINATION_DEFAULT_LIMIT).toBe(10);
  });
});
