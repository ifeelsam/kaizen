import { addDays } from './dates';

// How much each muscle is worked. A set counts fully for its primary muscles and half for its secondary ones.

export interface MuscleWork {
  sets: number;
  primary: string[];
  secondary: string[];
}

export function weightedSets(exercises: MuscleWork[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of exercises) {
    if (e.sets <= 0) continue;
    for (const m of e.primary) out[m] = (out[m] ?? 0) + e.sets;
    for (const m of e.secondary) out[m] = (out[m] ?? 0) + e.sets / 2;
  }
  return out;
}

/** The biggest muscles as whole percentages of all the work. Ties go alphabetically. */
export function topMuscleShares(work: Record<string, number>, n: number): { muscle: string; pct: number }[] {
  const entries = Object.entries(work);
  const total = entries.reduce((s, [, v]) => s + v, 0);
  if (total === 0) return [];
  return entries
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([muscle, v]) => ({ muscle, pct: Math.round((v / total) * 100) }));
}

/** Weighted sets per muscle for the Monday-to-Sunday week starting `weekStart`. Warm-ups and unknown exercises are left out. */
export function muscleSetsInWeek(
  sets: { exerciseId: string; date: string; isWarmup: boolean }[],
  muscles: Record<string, { primary: string[]; secondary: string[] }>,
  weekStart: string,
): Record<string, number> {
  const end = addDays(weekStart, 6);
  const work: MuscleWork[] = [];
  for (const s of sets) {
    const m = muscles[s.exerciseId];
    if (s.isWarmup || !m || s.date < weekStart || s.date > end) continue;
    work.push({ sets: 1, primary: m.primary, secondary: m.secondary });
  }
  return weightedSets(work);
}
