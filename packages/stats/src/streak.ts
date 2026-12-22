import { addDays } from './dates';
import { resolveWeek, weekStartOf, type OverrideRow, type PlanDay } from './schedule';

export interface StreakInput {
  today: string;
  /** The day the program began ('YYYY-MM-DD'). Weeks before it do not count. */
  programStart: string;
  days: PlanDay[];
  /** Every stored override, so past swaps and rest days are respected. Deleted ones are not passed in. */
  overrides: OverrideRow[];
  /** One date per finished session, on the day it was done. Two sessions on a day are two entries. */
  doneDates: string[];
  /** The plan of past weeks trained on another program, by week start (see plansByWeek). Other weeks use `days`. */
  pastPlans?: Record<string, PlanDay[]>;
}

/**
 * Which plan each week should be judged by: that of the program trained that week, so changing program never rewrites
 * the past. In a week with two programs the one with fewer training days counts.
 */
export function plansByWeek(sessions: { date: string; dayId: string | null }[], dayProgram: Record<string, string>, programs: Record<string, PlanDay[]>): Record<string, PlanDay[]> {
  const out: Record<string, PlanDay[]> = {};
  for (const s of sessions) {
    const plan = s.dayId === null ? undefined : programs[dayProgram[s.dayId] ?? ''];
    if (!plan?.length) continue;
    const ws = weekStartOf(s.date);
    if (!out[ws] || plan.length < out[ws].length) out[ws] = plan;
  }
  return out;
}

/** The plan for the week starting `ws`. The running week always follows the current program. */
export const planOfWeek = (ws: string, { today, days, pastPlans }: Pick<StreakInput, 'today' | 'days' | 'pastPlans'>): PlanDay[] => (ws === weekStartOf(today) ? days : (pastPlans?.[ws] ?? days));

/**
 * Workout streak in weeks. A week is met when it has at least as many finished sessions as the plan
 * for that week (swaps, rest days and short versions are already in the plan). A week that is still going
 * never breaks the streak, and adds to it once met. A week with nothing planned and nothing done is skipped.
 * Training in a week the plan left free counts as met.
 */
export function workoutStreak(input: StreakInput): { current: number; best: number } {
  const { today, programStart, overrides, doneDates } = input;
  const first = weekStartOf(programStart);
  const thisWeek = weekStartOf(today);
  let run = 0;
  let best = 0;
  let currentWeekMet = false;

  for (let ws = first; ws <= thisWeek; ws = addDays(ws, 7)) {
    const end = addDays(ws, 6);
    const planned = resolveWeek(ws, planOfWeek(ws, input), overrides).filter((s) => s.dayId !== null).length;
    const done = doneDates.filter((d) => d >= ws && d <= end && d >= programStart).length;
    const met = planned > 0 ? done >= planned : done > 0;
    const skipped = planned === 0 && done === 0;

    if (ws === thisWeek) {
      currentWeekMet = met;
    } else if (met) {
      run += 1;
      best = Math.max(best, run);
    } else if (!skipped) {
      run = 0;
    }
  }

  const current = currentWeekMet ? run + 1 : run;
  return { current, best: Math.max(best, current) };
}

/** Sessions planned (up to today) and finished over the last `weeks` weeks, this one included, never before the program started. */
export function workoutsInRecentWeeks(input: StreakInput, weeks = 3): { planned: number; done: number } {
  const { today, programStart, overrides, doneDates } = input;
  const first = addDays(weekStartOf(today), -7 * (weeks - 1));
  const from = first < programStart ? programStart : first;
  let planned = 0;
  for (let ws = first; ws <= today; ws = addDays(ws, 7)) {
    planned += resolveWeek(ws, planOfWeek(ws, input), overrides).filter((s) => s.dayId !== null && s.date >= from && s.date <= today).length;
  }
  return { planned, done: doneDates.filter((d) => d >= from && d <= today).length };
}
