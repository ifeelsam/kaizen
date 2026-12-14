// Personal records, always recomputed from the sets, so editing or deleting an old set fixes them by itself.

export interface LoggedSet {
  id: string;
  exerciseId: string;
  /** 'YYYY-MM-DD' */
  date: string;
  weightKg: number;
  reps: number;
  isWarmup: boolean;
}

/** Epley one-rep-max estimate. */
export const epley = (weightKg: number, reps: number) => (reps <= 0 ? 0 : reps === 1 ? weightKg : weightKg * (1 + reps / 30));

const E1RM_MAX_REPS = 12; // the estimate is unreliable for long sets

export interface ExerciseRecords {
  heaviest: { weightKg: number; reps: number; date: string } | null;
  /** Most reps at each weight used. */
  repsAtWeight: Map<number, { reps: number; date: string }>;
  e1rm: { value: number; weightKg: number; reps: number; date: string } | null;
}

/** Records per exercise. Warm-ups and sets with no reps are ignored. A bodyweight (0 kg) set has no heaviest or one-rep max. */
export function personalRecords(sets: LoggedSet[]): Map<string, ExerciseRecords> {
  const out = new Map<string, ExerciseRecords>();
  for (const s of sets) {
    if (s.isWarmup || !(s.reps > 0) || !(s.weightKg >= 0)) continue;
    let r = out.get(s.exerciseId);
    if (!r) out.set(s.exerciseId, (r = { heaviest: null, repsAtWeight: new Map(), e1rm: null }));

    const best = r.repsAtWeight.get(s.weightKg);
    if (!best || s.reps > best.reps || (s.reps === best.reps && s.date < best.date)) r.repsAtWeight.set(s.weightKg, { reps: s.reps, date: s.date });

    if (s.weightKg > 0) {
      const h = r.heaviest;
      if (!h || s.weightKg > h.weightKg || (s.weightKg === h.weightKg && (s.reps > h.reps || (s.reps === h.reps && s.date < h.date)))) r.heaviest = { weightKg: s.weightKg, reps: s.reps, date: s.date };
      if (s.reps <= E1RM_MAX_REPS) {
        const value = epley(s.weightKg, s.reps);
        if (!r.e1rm || value > r.e1rm.value) r.e1rm = { value, weightKg: s.weightKg, reps: s.reps, date: s.date };
      }
    }
  }
  return out;
}

export interface NewRecord {
  exerciseId: string;
  kind: 'heaviest' | 'reps' | 'e1rm';
  weightKg: number;
  reps: number;
  /** kg gained for heaviest and e1rm, reps gained for reps. */
  change: number;
}

/**
 * What `session` beat from `history`. One record per exercise at most: heaviest set first, then most reps at a
 * weight you have used before, then a higher estimated one-rep max. An exercise with no history has nothing to beat.
 * Exercises come in the order the session did them.
 */
export function newRecords(history: LoggedSet[], session: LoggedSet[]): NewRecord[] {
  const before = personalRecords(history);
  const now = personalRecords(session);
  const order: string[] = [];
  for (const s of session) if (!order.includes(s.exerciseId)) order.push(s.exerciseId);

  const out: NewRecord[] = [];
  for (const exerciseId of order) {
    const old = before.get(exerciseId);
    const cur = now.get(exerciseId);
    if (!old || !cur) continue;

    if (cur.heaviest && cur.heaviest.weightKg > (old.heaviest?.weightKg ?? 0)) {
      out.push({ exerciseId, kind: 'heaviest', weightKg: cur.heaviest.weightKg, reps: cur.heaviest.reps, change: cur.heaviest.weightKg - (old.heaviest?.weightKg ?? 0) });
      continue;
    }
    const weights = [...cur.repsAtWeight.keys()].sort((a, b) => b - a);
    const w = weights.find((x) => old.repsAtWeight.has(x) && cur.repsAtWeight.get(x)!.reps > old.repsAtWeight.get(x)!.reps);
    if (w !== undefined) {
      const reps = cur.repsAtWeight.get(w)!.reps;
      out.push({ exerciseId, kind: 'reps', weightKg: w, reps, change: reps - old.repsAtWeight.get(w)!.reps });
      continue;
    }
    if (cur.e1rm && old.e1rm && cur.e1rm.value > old.e1rm.value + 1e-9) {
      out.push({ exerciseId, kind: 'e1rm', weightKg: cur.e1rm.weightKg, reps: cur.e1rm.reps, change: cur.e1rm.value - old.e1rm.value });
    }
  }
  return out;
}
