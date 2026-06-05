import { StreakService } from './streak.service';

/**
 * Focused unit test for the Bug 2026-06-05 streak fix:
 * `recordSessionCompleteIfStudiedToday` must only advance the streak when the
 * user was actually scored TODAY (an evaluation_histories row whose local date
 * == today). Re-viewing an old result, or merely opening the app on a later
 * day, must NOT advance the streak.
 *
 * Self-contained: StreakService is instantiated with stub dependencies (no
 * Nest TestingModule), so this spec is unaffected by unrelated repo/spec drift.
 */
describe('StreakService.recordSessionCompleteIfStudiedToday', () => {
  const TZ = 'GMT+7';

  function makeService(maxEvalAt: Date | null) {
    const userRepo = {
      findOne: jest.fn().mockResolvedValue({ id: 'u1', timeZone: TZ }),
    };
    const dataSource = {
      query: jest.fn().mockResolvedValue([{ lastAt: maxEvalAt }]),
    };
    const service = new StreakService(
      {} as any, // streakRepo (unused here — recordSessionComplete is spied)
      userRepo as any,
      {} as any, // coinTxRepo
      {} as any, // coinService
      {} as any, // cacheInvalidation
      dataSource as any,
    );
    const recordSpy = jest
      .spyOn(service, 'recordSessionComplete')
      .mockResolvedValue({ streakDays: 1 } as any);
    return { service, recordSpy, dataSource };
  }

  it('does NOT advance when the user has no evaluation at all', async () => {
    const { service, recordSpy } = makeService(null);
    const res = await service.recordSessionCompleteIfStudiedToday('u1');
    expect(res).toBeNull();
    expect(recordSpy).not.toHaveBeenCalled();
  });

  it('advances when the most recent evaluation is TODAY', async () => {
    const { service, recordSpy } = makeService(new Date());
    await service.recordSessionCompleteIfStudiedToday('u1');
    expect(recordSpy).toHaveBeenCalledWith('u1', TZ);
  });

  it('does NOT advance when the most recent evaluation was a previous day', async () => {
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    const { service, recordSpy } = makeService(threeDaysAgo);
    const res = await service.recordSessionCompleteIfStudiedToday('u1');
    expect(res).toBeNull();
    expect(recordSpy).not.toHaveBeenCalled();
  });

  it('returns null for an empty userId without querying', async () => {
    const { service, recordSpy, dataSource } = makeService(new Date());
    const res = await service.recordSessionCompleteIfStudiedToday('');
    expect(res).toBeNull();
    expect(dataSource.query).not.toHaveBeenCalled();
    expect(recordSpy).not.toHaveBeenCalled();
  });
});
