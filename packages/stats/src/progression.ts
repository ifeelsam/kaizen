// Double progression: stay at a weight until every set reaches the top of the rep range, then add the step.

export interface SetResult {
  weightKg: number;
  reps: number;
}

export interface Suggestion {
  weightKg: number;
  reps: number;
  /** first = no history, up = add weight, down = go lighter, same = keep the weight and add a rep. */
  kind: 'first' | 'up' | 'down' | 'same';
}

/** `last` is the working sets of the previous session for this exercise, in order. The first set is the top set. */
export function suggestNext(last: SetResult[] | null, range: { repMin: number; repMax: number }, stepKg: number): Suggestion {
  if (!last || last.length === 0) return { weightKg: 0, reps: range.repMin, kind: 'first' };
  const top = last[0]!;
  if (top.reps < range.repMin) return { weightKg: Math.max(0, Number((top.weightKg - stepKg).toFixed(2))), reps: range.repMin, kind: 'down' };
  if (last.every((s) => s.reps >= range.repMax)) {
    if (top.weightKg === 0) return { weightKg: 0, reps: range.repMax, kind: 'same' };
    return { weightKg: Number((top.weightKg + stepKg).toFixed(2)), reps: range.repMin, kind: 'up' };
  }
  const weakest = Math.min(...last.map((s) => s.reps));
  return { weightKg: top.weightKg, reps: Math.min(range.repMax, Math.max(range.repMin, weakest + 1)), kind: 'same' };
}
