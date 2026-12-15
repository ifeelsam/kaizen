// What one exercise looks like over time, always worked out from the logged sets (nothing stored).

export interface HistorySet {
  sessionId: string;
  /** 'YYYY-MM-DD' */
  date: string;
  /** When the session started (ms): orders two sessions on the same day. */
  startedAt: number;
  weightKg: number;
  reps: number;
  isWarmup: boolean;
}

export interface HistorySession {
  sessionId: string;
  date: string;
  /** Working sets in the order they were done. */
  sets: { weightKg: number; reps: number }[];
  topWeightKg: number;
}

export interface ExerciseHistory {
  /** Newest first. */
  sessions: HistorySession[];
  /** The heaviest working set ever; at the same weight, the most reps, then the most recent. */
  best: { weightKg: number; reps: number; date: string } | null;
  /** Top weight of the latest session against the first one, with the date it counts from. Null before a second session. */
  change: { sinceDate: string; kg: number } | null;
}

/** `sets` must be in the order they were done (the order used inside a session). Warm-ups and sets with no reps are ignored. */
export function exerciseHistory(sets: HistorySet[]): ExerciseHistory {
  const bySession = new Map<string, HistorySession & { startedAt: number }>();
  for (const x of sets) {
    if (x.isWarmup || !(x.reps > 0) || !(x.weightKg >= 0)) continue;
    let s = bySession.get(x.sessionId);
    if (!s) bySession.set(x.sessionId, (s = { sessionId: x.sessionId, date: x.date, startedAt: x.startedAt, sets: [], topWeightKg: 0 }));
    s.sets.push({ weightKg: x.weightKg, reps: x.reps });
    s.topWeightKg = Math.max(s.topWeightKg, x.weightKg);
  }
  const oldestFirst = [...bySession.values()].sort((a, b) => a.startedAt - b.startedAt || a.date.localeCompare(b.date));

  let best: ExerciseHistory['best'] = null;
  for (const s of oldestFirst) {
    for (const set of s.sets) {
      // Walking oldest to newest with >=, so a tie goes to the more recent set.
      if (!best || set.weightKg > best.weightKg || (set.weightKg === best.weightKg && set.reps >= best.reps)) best = { weightKg: set.weightKg, reps: set.reps, date: s.date };
    }
  }

  const first = oldestFirst[0];
  const last = oldestFirst[oldestFirst.length - 1];
  const change = first && last && first !== last ? { sinceDate: first.date, kg: last.topWeightKg - first.topWeightKg } : null;

  return { sessions: oldestFirst.reverse().map(({ startedAt: _s, ...rest }) => rest), best, change };
}
