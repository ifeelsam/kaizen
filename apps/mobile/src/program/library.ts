import { moves } from '@fitness/data';
import type { Db } from '../db/types';

export interface LibraryExercise {
  id: string;
  name: string;
  equipment: string | null;
  primary: string[];
  secondary: string[];
}

/** The muscle filters of the exercise picker, and the library's muscles behind each. */
export const MUSCLE_GROUPS: { id: string; label: string; muscles: string[] }[] = [
  { id: 'chest', label: 'Chest', muscles: ['chest'] },
  { id: 'back', label: 'Back', muscles: ['lats', 'middle back', 'lower back', 'traps'] },
  { id: 'shoulders', label: 'Shoulders', muscles: ['shoulders'] },
  { id: 'arms', label: 'Arms', muscles: ['biceps', 'triceps', 'forearms'] },
  { id: 'legs', label: 'Legs', muscles: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors'] },
  { id: 'core', label: 'Core', muscles: ['abdominals'] },
];

// The exercises the built-in programs use are the well-known ones, so they lead the list.
const WELL_KNOWN = new Set(Object.values(moves).flatMap((m) => [m.gym, m.dumbbells, m.bodyweight]).filter((x): x is string => x !== null));

/** Everything that is done in sets and reps. Stretches, cardio and foam rolling do not fit a program day. */
export async function loadLibrary(db: Db): Promise<LibraryExercise[]> {
  const rows = await db.all<{ id: string; name: string; equipment: string | null; p: string; s: string }>(
    "SELECT id, name, equipment, primary_muscles AS p, secondary_muscles AS s FROM exercises WHERE category NOT IN ('stretching', 'cardio') AND COALESCE(equipment, '') <> 'foam roll' ORDER BY name",
  );
  return rows.map((r) => ({ id: r.id, name: r.name, equipment: r.equipment, primary: JSON.parse(r.p) as string[], secondary: JSON.parse(r.s) as string[] }));
}

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** Exercises whose name, equipment or main muscle hold every typed word, in the chosen muscle group. Best first. */
export function searchLibrary(all: LibraryExercise[], query: string, group: string | null): LibraryExercise[] {
  const muscles = MUSCLE_GROUPS.find((g) => g.id === group)?.muscles;
  const q = words(query);
  const scored: { e: LibraryExercise; score: number }[] = [];
  for (const e of all) {
    if (muscles && !e.primary.some((m) => muscles.includes(m))) continue;
    const name = words(e.name);
    const rest = words([e.equipment ?? '', ...e.primary].join(' '));
    if (!q.every((w) => name.some((n) => n.startsWith(w)) || rest.some((n) => n.startsWith(w)))) continue;
    const inName = q.filter((w) => name.some((n) => n.startsWith(w))).length;
    scored.push({ e, score: inName * 2 + (q.length > 0 && name[0]?.startsWith(q[0]!) ? 1 : 0) + (WELL_KNOWN.has(e.id) ? 3 : 0) });
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.e); // a stable sort: ties stay alphabetical
}
