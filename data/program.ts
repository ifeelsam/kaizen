import type { Equipment, Move, Template } from './types';

export interface BuiltExercise {
  exerciseId: string;
  sets: number;
  repMin: number;
  repMax: number;
  stepKg: number;
}
export interface BuiltDay {
  name: string;
  exercises: BuiltExercise[];
}

const MIN_SETS = 2;
const MIN_EXERCISES = 3;

/** Working sets that fit a session: about 2.5 minutes a set, after a 5 minute warm-up. */
export const setBudget = (minutes: number) => Math.floor((minutes - 5) / 2.5);

/**
 * Turns a template into real exercises for the chosen equipment, trimmed to the session length.
 * Trimming takes a set from the exercise with the most sets (the later one on a tie, so accessories go first),
 * never below 2 sets; when every exercise is at 2 sets it drops the last exercise, never below 3 exercises.
 */
export function buildProgram(template: Template, equipment: Equipment, minutes: number, moves: Record<string, Move>): BuiltDay[] {
  const budget = setBudget(minutes);
  return template.days.map((day) => {
    const exercises: BuiltExercise[] = [];
    for (const slot of day.slots) {
      const exerciseId = moves[slot.move]![equipment];
      if (exerciseId !== null) exercises.push({ exerciseId, sets: slot.sets, repMin: slot.repMin, repMax: slot.repMax, stepKg: slot.stepKg });
    }
    let total = exercises.reduce((n, e) => n + e.sets, 0);
    while (total > budget) {
      const most = Math.max(...exercises.map((e) => e.sets));
      if (most > MIN_SETS) {
        exercises[exercises.map((e) => e.sets).lastIndexOf(most)]!.sets -= 1;
        total -= 1;
      } else if (exercises.length > MIN_EXERCISES) {
        total -= exercises.pop()!.sets;
      } else break;
    }
    return { name: day.name, exercises };
  });
}

/**
 * The weekday (0 = Monday) of each program day, in order. Sessions go on the chosen weekdays,
 * starting from `start` and wrapping round the week. A start that is not a chosen day moves to the next chosen one.
 */
export function assignWeekdays(selected: number[], start: number): number[] {
  if (selected.length === 0) throw new Error('choose at least one training day');
  const sorted = [...selected].sort((a, b) => a - b);
  const first = sorted.findIndex((w) => w >= start);
  return first <= 0 ? sorted : [...sorted.slice(first), ...sorted.slice(0, first)];
}

/** The first training day on or after today's weekday, wrapping to next week. */
export const firstSessionWeekday = (selected: number[], today: number) => assignWeekdays(selected, today)[0]!;
