import { describe, expect, it } from 'vitest';
import { loggingConsistency } from './consistency';

describe('loggingConsistency', () => {
  const today = '2026-12-14';

  it('counts days with a meal in the last 7 days, today included', () => {
    const r = loggingConsistency(['2026-12-14', '2026-12-13', '2026-12-11', '2026-12-08'], today);
    expect(r.logged).toBe(4);
    expect(r.of).toBe(7);
    expect(r.days.map((d) => d.date)).toEqual(['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14']);
    expect(r.days.map((d) => d.logged)).toEqual([true, false, false, true, false, true, true]);
  });

  it('several meals on one day count once', () => {
    expect(loggingConsistency(['2026-12-14', '2026-12-14', '2026-12-14'], today).logged).toBe(1);
  });

  it('ignores days outside the window, including the future', () => {
    expect(loggingConsistency(['2026-12-07', '2026-12-15'], today).logged).toBe(0);
  });

  it('is 0 of 7 with nothing logged, and 7 of 7 with every day', () => {
    expect(loggingConsistency([], today)).toMatchObject({ logged: 0, of: 7 });
    expect(loggingConsistency(['08', '09', '10', '11', '12', '13', '14'].map((d) => `2026-12-${d}`), today).logged).toBe(7);
  });

  it('crosses a month end', () => {
    const r = loggingConsistency(['2026-12-30', '2027-01-02'], '2027-01-03');
    expect(r.logged).toBe(2);
    expect(r.days[0]!.date).toBe('2026-12-28');
  });
});
