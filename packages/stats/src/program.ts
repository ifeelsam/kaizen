// A program while it is being edited, what makes it valid, and finding exercises for it. Shared by the app and the web
// dashboard, so both accept exactly the same programs.

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const LIMITS = { name: 40, exercises: 15, sets: 10, reps: 50 } as const;

export interface DraftExercise {
  /** Row id once saved. */
  id?: string;
  exerciseId: string;
  name: string;
  primary: string[];
  secondary: string[];
  sets: number;
  repMin: number;
  repMax: number;
  stepKg: number;
}
export interface DraftDay {
  id?: string;
  name: string;
  /** 0 = Monday. Each day of a program has its own weekday. */
  weekday: number;
  exercises: DraftExercise[];
}
export interface ProgramDraft {
  id?: string;
  templateId: string | null;
  name: string;
  days: DraftDay[];
}

/** What stops this draft being saved, in words for the person, or null when it is fine. */
export function draftProblem(d: ProgramDraft): string | null {
  const whole = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi;
  if (!d.name.trim()) return 'Give your program a name.';
  if (d.name.trim().length > LIMITS.name) return `Keep the name to ${LIMITS.name} letters.`;
  if (d.days.length === 0) return 'Pick at least one training day.';
  if (d.days.some((x) => !whole(x.weekday, 0, 6)) || new Set(d.days.map((x) => x.weekday)).size !== d.days.length) return 'Each training day needs its own weekday.';
  for (const day of d.days) {
    const where = DOW[day.weekday]!;
    if (!day.name.trim()) return `Give ${where} a name.`;
    if (day.name.trim().length > LIMITS.name) return `Keep the name of ${where} to ${LIMITS.name} letters.`;
    if (day.exercises.length === 0) return `Add an exercise to ${day.name.trim()} (${where}).`;
    if (day.exercises.length > LIMITS.exercises) return `${day.name.trim()} has more than ${LIMITS.exercises} exercises.`;
    if (new Set(day.exercises.map((e) => e.exerciseId)).size !== day.exercises.length) return `${day.name.trim()} has the same exercise twice.`;
    for (const e of day.exercises) {
      if (!whole(e.sets, 1, LIMITS.sets)) return `${e.name}: use 1 to ${LIMITS.sets} sets.`;
      if (!whole(e.repMin, 1, LIMITS.reps) || !whole(e.repMax, 1, LIMITS.reps) || e.repMin > e.repMax) return `${e.name}: check the reps.`;
      if (!Number.isFinite(e.stepKg) || e.stepKg <= 0 || e.stepKg > 50) return `${e.name}: check the weight step.`;
    }
  }
  return null;
}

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

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** Exercises whose name, equipment or main muscle hold every typed word, in the chosen muscle group. Best first, well-known ones leading. */
export function searchLibrary(all: LibraryExercise[], query: string, group: string | null, wellKnown: ReadonlySet<string>): LibraryExercise[] {
  const muscles = MUSCLE_GROUPS.find((g) => g.id === group)?.muscles;
  const q = words(query);
  const scored: { e: LibraryExercise; score: number }[] = [];
  for (const e of all) {
    if (muscles && !e.primary.some((m) => muscles.includes(m))) continue;
    const name = words(e.name);
    const rest = words([e.equipment ?? '', ...e.primary].join(' '));
    if (!q.every((w) => name.some((n) => n.startsWith(w)) || rest.some((n) => n.startsWith(w)))) continue;
    const inName = q.filter((w) => name.some((n) => n.startsWith(w))).length;
    scored.push({ e, score: inName * 2 + (q.length > 0 && name[0]?.startsWith(q[0]!) ? 1 : 0) + (wellKnown.has(e.id) ? 3 : 0) });
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.e); // a stable sort: ties stay alphabetical
}
