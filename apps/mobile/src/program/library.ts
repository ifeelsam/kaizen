import { moves } from '@fitness/data';
import type { LibraryExercise } from '@fitness/stats';
import type { Db } from '../db/types';

// The exercises the built-in programs use are the well-known ones, so they lead the list.
export const WELL_KNOWN = new Set(Object.values(moves).flatMap((m) => [m.gym, m.dumbbells, m.bodyweight]).filter((x): x is string => x !== null));

/** Everything that is done in sets and reps. Stretches, cardio and foam rolling do not fit a program day. */
export async function loadLibrary(db: Db): Promise<LibraryExercise[]> {
  const rows = await db.all<{ id: string; name: string; equipment: string | null; p: string; s: string }>(
    "SELECT id, name, equipment, primary_muscles AS p, secondary_muscles AS s FROM exercises WHERE category NOT IN ('stretching', 'cardio') AND COALESCE(equipment, '') <> 'foam roll' ORDER BY name",
  );
  return rows.map((r) => ({ id: r.id, name: r.name, equipment: r.equipment, primary: JSON.parse(r.p) as string[], secondary: JSON.parse(r.s) as string[] }));
}
