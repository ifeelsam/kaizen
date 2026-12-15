import { exerciseHistory, type ExerciseHistory, type HistorySet } from '@fitness/stats';
import type { Db } from '../db/types';
import { parseImages } from './images';

export interface ExerciseGuide {
  id: string;
  name: string;
  /** The library's own photo paths, used when the design has no photo for this exercise. */
  images: string[];
  primary: string[];
  secondary: string[];
  instructions: string[];
  history: ExerciseHistory;
}

/** The library's photos of one exercise, or none if it has none or is not in the library. */
export async function loadExerciseImages(db: Db, exerciseId: string): Promise<string[]> {
  const [row] = await db.all<{ images: string }>('SELECT images FROM exercises WHERE id = ?', [exerciseId]);
  return parseImages(row?.images);
}

const list = (json: string | null): string[] => {
  try {
    const v = JSON.parse(json ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

/** An exercise's guide: how to do it, and how you have done it, worked out from your finished workouts as they are now. */
export async function loadExerciseGuide(db: Db, exerciseId: string): Promise<ExerciseGuide | null> {
  const [row] = await db.all<{ id: string; name: string; images: string; primary_muscles: string; secondary_muscles: string; instructions: string }>(
    'SELECT id, name, images, primary_muscles, secondary_muscles, instructions FROM exercises WHERE id = ?',
    [exerciseId],
  );
  if (!row) return null;
  const sets = await db.all<{ session_id: string; date: string; started_at: number; weight_kg: number; reps: number; is_warmup: number }>(
    `SELECT s.session_id, x.date, x.started_at, s.weight_kg, s.reps, s.is_warmup
       FROM sets s JOIN sessions x ON x.id = s.session_id AND x.deleted = 0 AND x.status = 'done'
      WHERE s.deleted = 0 AND s.done_at IS NOT NULL AND s.exercise_id = ?
      ORDER BY x.started_at, s.position, s.set_index`,
    [exerciseId],
  );
  const history: HistorySet[] = sets.map((r) => ({ sessionId: r.session_id, date: r.date, startedAt: r.started_at, weightKg: r.weight_kg, reps: r.reps, isWarmup: r.is_warmup === 1 }));
  return {
    id: row.id,
    name: row.name,
    images: parseImages(row.images),
    primary: list(row.primary_muscles),
    secondary: list(row.secondary_muscles),
    instructions: list(row.instructions),
    history: exerciseHistory(history),
  };
}
