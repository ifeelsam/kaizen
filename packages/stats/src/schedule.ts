// The weekly plan. A program day sits on a weekday; an override changes one date (a swap, a rest day, a short version).
// Everything here returns new values and never touches storage. Past days are never changed.
import { addDays, weekdayOf } from './dates';

export interface PlanDay {
  id: string;
  /** 0 = Monday. Null = not on the weekly plan. */
  weekday: number | null;
}

/** What one date holds: a program day, or a rest day (dayId null). `short` is the 30-minute version. */
export interface Slot {
  date: string;
  dayId: string | null;
  short: boolean;
}

/** A stored override of one date. */
export interface OverrideRow {
  id: string;
  date: string;
  dayId: string | null;
  isRest: boolean;
  short: boolean;
}

export type OverrideOp = { kind: 'insert'; slot: Slot } | { kind: 'update'; id: string; slot: Slot } | { kind: 'remove'; id: string };

export const weekStartOf = (date: string) => addDays(date, -weekdayOf(date));

export function baseSlot(date: string, days: PlanDay[]): Slot {
  const day = days.find((d) => d.weekday === weekdayOf(date));
  return { date, dayId: day?.id ?? null, short: false };
}

/** The seven days from `weekStart` (a Monday): the base plan with overrides on top. */
export function resolveWeek(weekStart: string, days: PlanDay[], overrides: OverrideRow[]): Slot[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekStart, i);
    const base = baseSlot(date, days);
    const o = overrides.find((x) => x.date === date);
    if (!o) return base;
    // ponytail: an override for a day that is no longer in the program (program switched, synced from elsewhere) falls back to the plan
    const known = o.dayId !== null && days.some((d) => d.id === o.dayId);
    const dayId = o.isRest ? null : known ? o.dayId : base.dayId;
    return { date, dayId, short: dayId === null ? false : o.short };
  });
}

function assertNotPast(slot: Slot, today: string) {
  if (slot.date < today) throw new Error(`${slot.date} is in the past`);
}

/** Exchanges two days, including rest days. Returns the days that changed. A short version moves with its session. */
export function swapSlots(week: Slot[], a: number, b: number, today: string): Slot[] {
  const [sa, sb] = [week[a]!, week[b]!];
  assertNotPast(sa, today);
  assertNotPast(sb, today);
  if (a === b || (sa.dayId === null && sb.dayId === null)) return [];
  return [
    { date: sa.date, dayId: sb.dayId, short: sb.short },
    { date: sb.date, dayId: sa.dayId, short: sa.short },
  ];
}

/** "Swap with tomorrow". Null on the last day of the week. */
export function swapWithNext(week: Slot[], i: number, today: string): Slot[] | null {
  return i >= week.length - 1 ? null : swapSlots(week, i, i + 1, today);
}

/**
 * "Rest today and shift the week": today becomes a rest day and each session up to the next rest day moves one day
 * later, using that rest day up. Null when today is a rest day or no rest day is left this week (a session would fall off).
 */
export function restTodayShift(week: Slot[], today: string): Slot[] | null {
  const i = week.findIndex((s) => s.date === today);
  if (i < 0 || week[i]!.dayId === null) return null;
  const r = week.findIndex((s, k) => k > i && s.dayId === null);
  if (r < 0) return null;
  const changed: Slot[] = [{ date: today, dayId: null, short: false }];
  for (let k = i + 1; k <= r; k++) changed.push({ date: week[k]!.date, dayId: week[k - 1]!.dayId, short: week[k - 1]!.short });
  return changed;
}

export function setShort(week: Slot[], i: number, short: boolean, today: string): Slot[] {
  const s = week[i]!;
  assertNotPast(s, today);
  if (s.dayId === null) throw new Error('a rest day has no short version');
  return [{ ...s, short }];
}

/**
 * Turns changed days into the smallest set of stored writes. A day equal to the base plan keeps no override,
 * so a change to the program later is not hidden by stale overrides, and undoing a change removes its rows.
 */
export function overrideOps(changed: Slot[], days: PlanDay[], existing: OverrideRow[]): OverrideOp[] {
  const ops: OverrideOp[] = [];
  for (const raw of changed) {
    const slot: Slot = { ...raw, short: raw.dayId === null ? false : raw.short };
    const base = baseSlot(slot.date, days);
    const row = existing.find((o) => o.date === slot.date);
    const same = slot.dayId === base.dayId && slot.short === base.short;
    if (same) {
      if (row) ops.push({ kind: 'remove', id: row.id });
    } else ops.push(row ? { kind: 'update', id: row.id, slot } : { kind: 'insert', slot });
  }
  return ops;
}

/**
 * Puts the session on day `from` onto today (a missed session, or one you want to do now). If today already has a
 * session, it and the ones after it move one day later up to the next rest day, as in restTodayShift.
 * The source day is left alone. Null when there is no session to move or no rest day left to absorb the shift.
 */
export function moveToToday(week: Slot[], from: number, today: string): Slot[] | null {
  const src = week[from]!;
  const i = week.findIndex((s) => s.date === today);
  if (i < 0 || src.dayId === null) return null;
  if (week[i]!.date === src.date) return [];
  const mine: Slot = { date: today, dayId: src.dayId, short: src.short };
  if (week[i]!.dayId === null) return [mine];
  const shifted = restTodayShift(week, today);
  return shifted ? [mine, ...shifted.slice(1)] : null;
}
