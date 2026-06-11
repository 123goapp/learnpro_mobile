import { CustomRoleplayService } from './custom-roleplay.service';

describe('CustomRoleplayService', () => {
  const buildService = () =>
    new CustomRoleplayService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any, // characterRepo
      {} as any, // userRepo
    );

  it('parses valid GPT response with exactly 3 tasks', () => {
    const svc = buildService() as any;
    const raw = JSON.stringify({
      icon: '☕',
      tasks: [
        { title: 'Start', content: 'Say hello' },
        { title: 'Ask', content: 'Ask for a drink' },
        { title: 'Close', content: 'Thank and finish' },
      ],
    });
    const parsed = svc.parseGptResult(raw);
    expect(parsed.icon).toBe('☕');
    expect(parsed.tasks).toHaveLength(3);
  });

  it('rejects GPT response without exactly 3 tasks', () => {
    const svc = buildService() as any;
    const raw = JSON.stringify({
      icon: '☕',
      tasks: [{ title: 'Only', content: 'One' }],
    });
    expect(() => svc.parseGptResult(raw)).toThrow();
  });
});
