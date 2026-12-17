import { describe, expect, it } from 'vitest';
import { reminderTimes, restEndsAt, parseReminderTime } from './reminders';

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime(); // December 2026, local time
const slots = [
  { date: '2026-12-14', dayId: 'A' },
  { date: '2026-12-15', dayId: null },
  { date: '2026-12-16', dayId: 'B' },
  { date: '2026-12-17', dayId: null },
  { date: '2026-12-18', dayId: 'C' },
];

describe('parseReminderTime', () => {
  it('reads HH:MM, and nothing else', () => {
    expect(parseReminderTime('07:30')).toEqual({ hour: 7, minute: 30 });
    expect(parseReminderTime('00:00')).toEqual({ hour: 0, minute: 0 });
    expect(parseReminderTime('23:59')).toEqual({ hour: 23, minute: 59 });
    for (const bad of [null, '', '7:30', '24:00', '12:60', '12-30', 'noon']) expect(parseReminderTime(bad)).toBeNull();
  });
});

describe('reminderTimes', () => {
  it('is one reminder per training day, at the chosen time, none on rest days', () => {
    const r = reminderTimes({ now: at(13, 12), time: '07:30', slots, doneDates: [] });
    expect(r).toEqual([{ date: '2026-12-14', at: at(14, 7, 30) }, { date: '2026-12-16', at: at(16, 7, 30) }, { date: '2026-12-18', at: at(18, 7, 30) }]);
  });

  it('leaves out a time that has already passed today, but not later today', () => {
    expect(reminderTimes({ now: at(14, 8), time: '07:30', slots, doneDates: [] }).map((x) => x.date)).toEqual(['2026-12-16', '2026-12-18']);
    expect(reminderTimes({ now: at(14, 7), time: '07:30', slots, doneDates: [] }).map((x) => x.date)).toEqual(['2026-12-14', '2026-12-16', '2026-12-18']);
  });

  it('the exact minute is already past', () => {
    expect(reminderTimes({ now: at(14, 7, 30), time: '07:30', slots, doneDates: [] }).map((x) => x.date)).toEqual(['2026-12-16', '2026-12-18']);
  });

  it('does not remind you of a workout you already did', () => {
    expect(reminderTimes({ now: at(13, 12), time: '07:30', slots, doneDates: ['2026-12-14'] }).map((x) => x.date)).toEqual(['2026-12-16', '2026-12-18']);
  });

  it('follows a swapped day: the plan says where the workout is, not the weekday', () => {
    const swapped = [{ date: '2026-12-14', dayId: null }, { date: '2026-12-15', dayId: 'A' }];
    expect(reminderTimes({ now: at(13, 12), time: '18:00', slots: swapped, doneDates: [] }).map((x) => x.date)).toEqual(['2026-12-15']);
  });

  it('is empty with reminders off, a bad time, or nothing planned', () => {
    expect(reminderTimes({ now: at(13, 12), time: null, slots, doneDates: [] })).toEqual([]);
    expect(reminderTimes({ now: at(13, 12), time: '99:99', slots, doneDates: [] })).toEqual([]);
    expect(reminderTimes({ now: at(13, 12), time: '07:30', slots: [], doneDates: [] })).toEqual([]);
  });

  it('comes back in time order whatever order the days were given', () => {
    const r = reminderTimes({ now: at(13, 12), time: '07:30', slots: [...slots].reverse(), doneDates: [] });
    expect(r.map((x) => x.date)).toEqual(['2026-12-14', '2026-12-16', '2026-12-18']);
  });
});

describe('restEndsAt', () => {
  it('is when the rest ends, if that is still ahead', () => {
    expect(restEndsAt({ endAt: 10_000, totalMs: 90_000 }, 5_000)).toBe(10_000);
  });
  it('is nothing when there is no rest, or it is over', () => {
    expect(restEndsAt(null, 5_000)).toBeNull();
    expect(restEndsAt({ endAt: 5_000, totalMs: 90_000 }, 5_000)).toBeNull();
    expect(restEndsAt({ endAt: 4_000, totalMs: 90_000 }, 5_000)).toBeNull();
  });
});
