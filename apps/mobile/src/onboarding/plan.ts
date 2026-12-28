import { assignWeekdays, buildProgram, moves, programTypes, templates, type Equipment, type Template } from '@fitness/data';
import { addDays, dailyKcalTarget, maintenanceFromWeight, proteinTarget, weekdayOf, type Goal } from '@fitness/stats';
import type { Units } from '../units/convert';
import { daysUntil, type Answers, type Experience } from './save';

/** What onboarding holds while it is being filled in. Weights are kg. A number being retyped can be NaN. */
export interface Draft {
  goal: Goal;
  /** Track nutrition too. Off: no body weight and no targets are asked. */
  food: boolean;
  equipment: Equipment;
  experience: Experience;
  minutes: number;
  /** Training weekdays, 0 = Monday. */
  days: number[];
  /** Weekday of the first workout; null = the next training day. */
  first: number | null;
  /** Template id; null = the recommended one. */
  split: string | null;
  reminder: boolean;
  reminderTime: string;
  weightKg: number;
  goalKg: number;
  paceKg: number;
  units: Units;
  /** Typed over the suggestion; null = use the suggestion. */
  kcal: number | null;
  protein: number | null;
  steps: number;
}

export const initial: Draft = {
  goal: 'gain', food: true, equipment: 'gym', experience: 'beginner', minutes: 45,
  days: [0, 2, 4], first: null, split: null, reminder: false, reminderTime: '18:30',
  weightKg: 70, goalKg: 73, paceKg: 0.25, units: 'metric', kcal: null, protein: null, steps: 5000,
};

export const PACES = [0.1, 0.25, 0.5];

/** A goal weight to start from: 3 kg up or down. */
export const goalWeightFor = (goal: Goal, weightKg: number) => Number((weightKg + { gain: 3, lose: -3, maintain: 0 }[goal]).toFixed(1));

const NAMES: Record<string, string> = { strength: 'Strength A / B', chestback: 'Muscle groups' };
const BLURBS: Record<string, string> = {
  fullbody: 'Train all major muscle groups each session.',
  upperlower: 'Alternate upper and lower body workouts.',
  ppl: 'Group exercises by movement.',
  strength: 'Alternate two strength workouts.',
  chestback: 'Pair opposing muscles in three sessions.',
};
const typeOf = (t: Template) => programTypes.find((p) => p.id === t.type)!;
/** The short name of a split, or its full name when another split of that kind has the same number of days. */
export const splitName = (t: Template) =>
  templates.filter((x) => x.type === t.type && x.daysPerWeek === t.daysPerWeek).length > 1 ? t.name : (NAMES[t.type] ?? typeOf(t).name);
export const splitBlurb = (t: Template) => BLURBS[t.type] ?? typeOf(t).blurb;

/** The splits for this many days, recommended first, then in the library's order. */
export function splitOptions(d: Pick<Draft, 'days' | 'equipment'>): Template[] {
  const rank = (t: Template) => (t.recommended ? -1 : programTypes.indexOf(typeOf(t)));
  return templates
    .filter((t) => t.daysPerWeek === d.days.length && !(t.type === 'strength' && d.equipment === 'bodyweight'))
    .sort((a, b) => rank(a) - rank(b));
}

export function chosenTemplate(d: Draft): Template | null {
  const options = splitOptions(d);
  return options.find((t) => t.id === d.split) ?? options[0] ?? null;
}

/** The weekday of the first workout. */
export const startDay = (d: Draft, today: string) => (d.first !== null && d.days.includes(d.first) ? d.first : assignWeekdays(d.days, weekdayOf(today))[0]!);

/** The first week of workouts, in order, with the date each falls on. */
export function sessions(d: Draft, today: string) {
  const t = chosenTemplate(d);
  if (!t) return [];
  const start = startDay(d, today);
  const from = daysUntil(start, today);
  const built = buildProgram(t, d.equipment, d.minutes, moves);
  return assignWeekdays(d.days, start).map((weekday, i) => {
    const n = daysUntil(weekday, today);
    return { ...built[i]!, weekday, date: addDays(today, n < from ? n + 7 : n) };
  });
}

// ponytail: sex is not asked, so the higher of the two calorie floors is used; what is eaten and weighed corrects it later
const suggestion = (d: Draft) => dailyKcalTarget({ maintenance: maintenanceFromWeight(d.weightKg), goal: d.goal, paceKgPerWeek: d.paceKg, sex: 'male' });

export const targets = (d: Draft) => ({
  kcal: d.kcal ?? Math.round(suggestion(d).kcal / 50) * 50,
  protein: d.protein ?? proteinTarget(d.goal, d.weightKg),
});

/** Whole weeks to the goal weight, or null when there is none to reach or a safe calorie level leaves no room to lose. */
export function weeksToGoal(d: Draft): number | null {
  if (d.goal === 'maintain') return null;
  const pace = d.kcal === null ? suggestion(d).appliedPace : d.paceKg;
  return pace > 0 ? Math.max(1, Math.ceil(Math.abs(d.goalKg - d.weightKg) / pace - 1e-6)) : null;
}

const within = (n: number, lo: number, hi: number) => n >= lo && n <= hi;

/** What is wrong with the numbers on the targets screen, in words, or null. */
export function problem(d: Draft): string | null {
  if (!d.food) return null;
  const t = targets(d);
  const kg = d.goal === 'maintain' ? [d.weightKg] : [d.weightKg, d.goalKg];
  if ([...kg, t.kcal, t.protein, d.steps].some((n) => !(n > 0))) return 'Enter a positive number in each field.';
  if (kg.some((n) => !within(n, 30, 300))) return `Enter weights from ${d.units === 'imperial' ? '66 to 661 lb' : '30 to 300 kg'}.`;
  if (d.goal === 'gain' && d.goalKg <= d.weightKg) return 'Set a higher goal weight, or change your goal.';
  if (d.goal === 'lose' && d.goalKg >= d.weightKg) return 'Set a lower goal weight, or change your goal.';
  if (!within(t.kcal, 800, 6000)) return 'Set calories from 800 to 6,000.';
  if (t.protein > 500) return 'Set protein to 500 g or less.';
  if (!within(d.steps, 1000, 50_000)) return 'Set steps from 1,000 to 50,000.';
  return null;
}

export function toAnswers(d: Draft, today: string): Answers {
  const t = targets(d);
  const weighed = d.food && d.goal !== 'maintain';
  return {
    goal: d.goal,
    weightKg: d.food ? d.weightKg : null,
    goalWeightKg: weighed ? d.goalKg : null,
    paceKgPerWeek: weighed ? Number((d.kcal === null ? suggestion(d).appliedPace : d.paceKg).toFixed(2)) : 0,
    kcalTarget: d.food ? Math.round(t.kcal) : null,
    proteinG: d.food ? Math.round(t.protein) : null,
    stepsTarget: d.food ? Math.round(d.steps) : null,
    units: d.units,
    experience: d.experience,
    daysPerWeek: d.days.length,
    minutesPerSession: d.minutes,
    equipment: d.equipment,
    templateId: chosenTemplate(d)!.id,
    weekdays: [...d.days].sort((a, b) => a - b),
    startWeekday: startDay(d, today),
    reminderTime: d.reminder ? d.reminderTime : null,
  };
}
