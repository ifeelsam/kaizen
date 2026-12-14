import { describe, expect, it } from 'vitest';
import { addDays, localDate, weekdayOf } from './dates';

describe('addDays', () => {
  it('handles month, year and leap boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('weekdayOf', () => {
  it('counts Monday as 0', () => {
    expect(weekdayOf('2026-12-14')).toBe(0); // Monday
    expect(weekdayOf('2026-12-20')).toBe(6); // Sunday
    expect(weekdayOf('2028-02-29')).toBe(1); // leap day, Tuesday
  });
});

describe('localDate', () => {
  it('uses local parts, so just before midnight is still that day', () => {
    expect(localDate(new Date(2026, 11, 14, 23, 59))).toBe('2026-12-14');
    expect(localDate(new Date(2026, 0, 1, 0, 0))).toBe('2026-01-01');
  });
});
