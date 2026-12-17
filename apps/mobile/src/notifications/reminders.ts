import type { Rest } from '../workout/db';

export interface ReminderSlot {
  date: string;
  dayId: string | null;
}

/** 'HH:MM' as numbers, or null if it is not a valid time. */
export function parseReminderTime(time: string | null): { hour: number; minute: number } | null {
  const m = time?.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return m ? { hour: Number(m[1]), minute: Number(m[2]) } : null;
}

/**
 * When to remind about a workout: once on each training day in the plan (the plan as it stands, so a swapped or skipped day is
 * followed), at the chosen time, leaving out days already done and times that are past. Local time. In order.
 */
export function reminderTimes(a: { now: number; time: string | null; slots: ReminderSlot[]; doneDates: string[] }): { date: string; at: number }[] {
  const t = parseReminderTime(a.time);
  if (!t) return [];
  const done = new Set(a.doneDates);
  const out: { date: string; at: number }[] = [];
  for (const s of a.slots) {
    if (s.dayId === null || done.has(s.date)) continue;
    const [y, mo, d] = s.date.split('-').map(Number) as [number, number, number];
    const at = new Date(y, mo - 1, d, t.hour, t.minute).getTime();
    if (at > a.now) out.push({ date: s.date, at });
  }
  return out.sort((x, y) => x.at - y.at);
}

/** When to alert that a rest is over, or null if there is no rest or it already is. */
export function restEndsAt(rest: Rest | null, now: number): number | null {
  return rest && rest.endAt > now ? rest.endAt : null;
}
