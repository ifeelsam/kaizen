// "The machine is taken": which exercises can stand in for the one you planned.
import type { Db } from '../db/types';

export interface SwapExercise {
  id: string;
  name: string;
  equipment: string | null;
  mechanic: string | null;
  force: string | null;
  category: string;
  primary: string[];
}

const TRAINING = new Set(['strength', 'powerlifting']);
const NOT_A_LIFT = new Set(['foam roll']);

/**
 * Stand-ins for `current`, best first. They must work a main muscle of the same exercise. The ranking favours the same
 * kind of movement (compound or isolation, push or pull), and a different kind of equipment, because the usual reason to
 * swap is that the first choice is taken. Stretches, foam rolling and cardio are never offered.
 */
export function rankSwaps(current: SwapExercise, all: SwapExercise[], limit = 8): SwapExercise[] {
  const mine = new Set(current.primary);
  const scored: { e: SwapExercise; score: number }[] = [];
  for (const e of all) {
    if (e.id === current.id || !TRAINING.has(e.category) || (e.equipment !== null && NOT_A_LIFT.has(e.equipment))) continue;
    const shared = e.primary.filter((m) => mine.has(m)).length;
    if (shared === 0) continue;
    let score = shared + (e.primary[0] === current.primary[0] ? 2 : 0);
    if (e.mechanic !== null && e.mechanic === current.mechanic) score += 2;
    if (e.force !== null && e.force === current.force) score += 1;
    if (e.equipment !== null && e.equipment !== 'other' && e.equipment !== current.equipment) score += 2;
    scored.push({ e, score });
  }
  return scored.sort((a, b) => b.score - a.score || (a.e.id < b.e.id ? -1 : 1)).slice(0, limit).map((s) => s.e);
}

const list = (json: string): string[] => {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

interface Row {
  id: string;
  name: string;
  equipment: string | null;
  mechanic: string | null;
  force: string | null;
  category: string;
  primary_muscles: string;
}

/** Alternatives to an exercise from the library on this phone, leaving out ones already in today's workout. */
export async function swapCandidates(db: Db, currentId: string, alreadyIn: string[], limit = 8): Promise<SwapExercise[]> {
  const rows = (await db.all<Row>('SELECT id, name, equipment, mechanic, force, category, primary_muscles FROM exercises')).map((r) => ({
    id: r.id, name: r.name, equipment: r.equipment, mechanic: r.mechanic, force: r.force, category: r.category, primary: list(r.primary_muscles),
  }));
  const current = rows.find((r) => r.id === currentId);
  if (!current) return [];
  const taken = new Set(alreadyIn);
  return rankSwaps(current, rows.filter((r) => !taken.has(r.id)), limit);
}
