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

import { addMonths, monthCells, monthStartOf } from './dates';

describe('monthStartOf and addMonths', () => {
  it('finds the first of the month and steps months, across years', () => {
    expect(monthStartOf('2026-12-14')).toBe('2026-12-01');
    expect(addMonths('2026-12-01', 1)).toBe('2027-01-01');
    expect(addMonths('2026-01-01', -1)).toBe('2025-12-01');
    expect(addMonths('2026-12-01', 0)).toBe('2026-12-01');
  });
});

describe('monthCells', () => {
  it('pads the first week so Monday is the first column', () => {
    const c = monthCells('2026-12-01'); // 1 Dec 2026 is a Tuesday
    expect(c.slice(0, 3)).toEqual([null, '2026-12-01', '2026-12-02']);
    expect(c.filter((x) => x !== null)).toHaveLength(31);
    expect(c[c.length - 1]).toBe('2026-12-31');
  });
  it('has no padding when the month starts on Monday, and six when it starts on Sunday', () => {
    expect(monthCells('2026-06-01')[0]).toBe('2026-06-01'); // Monday
    const sun = monthCells('2026-11-01'); // Sunday
    expect(sun.slice(0, 7)).toEqual([null, null, null, null, null, null, '2026-11-01']);
  });
  it('knows February in a leap year', () => {
    expect(monthCells('2028-02-01').filter((x) => x !== null)).toHaveLength(29);
    expect(monthCells('2027-02-01').filter((x) => x !== null)).toHaveLength(28);
  });
});

import { ageOn } from './dates';

describe('ageOn', () => {
  it('counts whole years, so the birthday itself is the first day of the new age', () => {
    expect(ageOn('1996-07-01', '2026-06-30')).toBe(29);
    expect(ageOn('1996-07-01', '2026-07-01')).toBe(30);
    expect(ageOn('1996-07-01', '2026-12-14')).toBe(30);
  });
  it('handles a leap-day birthday', () => {
    expect(ageOn('2000-02-29', '2026-02-28')).toBe(25);
    expect(ageOn('2000-02-29', '2026-03-01')).toBe(26);
  });
});
