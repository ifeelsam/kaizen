import { ageOn, dailyKcalTarget, maintenanceKcal, proteinTarget, type ActivityLevel, type Goal, type Sex } from '@fitness/stats';

/** Calories and protein for the current goal, from the profile and today's weight. Null when the profile is missing something. */
export function suggestTargets(a: { sex: Sex | null; birthDate: string | null; heightCm: number | null; activity: ActivityLevel | null; goal: Goal; paceKgPerWeek: number; weightKg: number | null; today: string }) {
  if (!a.sex || !a.birthDate || !a.heightCm || !a.activity || !a.weightKg) return null;
  const maintenance = maintenanceKcal({ sex: a.sex, weightKg: a.weightKg, heightCm: a.heightCm, ageYears: ageOn(a.birthDate, a.today) }, a.activity);
  const target = dailyKcalTarget({ maintenance, goal: a.goal, paceKgPerWeek: a.goal === 'maintain' ? 0 : a.paceKgPerWeek, sex: a.sex });
  return { maintenance, kcal: target.kcal, protein: proteinTarget(a.goal, a.weightKg), clamped: target.clamped, appliedPace: target.appliedPace };
}
