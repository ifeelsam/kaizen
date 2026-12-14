import { dailyKcalTarget, estimatedDate, maintenanceKcal, proteinTarget, type ActivityLevel, type Goal, type KcalTarget, type Sex } from '@fitness/stats';

/** The body, goal and target fields of the onboarding draft. Null = not chosen yet. */
export interface Draft {
  sex: Sex | null;
  ageYears: number;
  heightCm: number;
  weightKg: number;
  goal: Goal | null;
  goalWeightKg: number;
  paceKgPerWeek: number;
  activity: ActivityLevel;
  /** Set when the user types over the suggestion; null = use the suggestion. */
  kcalOverride: number | null;
  proteinOverride: number | null;
}

export function derive(d: Draft, today: string) {
  if (d.sex === null || d.goal === null) return null;
  const maintenance = maintenanceKcal({ sex: d.sex, weightKg: d.weightKg, heightCm: d.heightCm, ageYears: d.ageYears }, d.activity);
  const pace = d.goal === 'maintain' ? 0 : d.paceKgPerWeek;
  const target: KcalTarget = dailyKcalTarget({ maintenance, goal: d.goal, paceKgPerWeek: pace, sex: d.sex });
  const suggestedProtein = proteinTarget(d.goal, d.weightKg);
  return {
    maintenance,
    target,
    suggestedKcal: target.kcal,
    suggestedProtein,
    kcal: d.kcalOverride ?? target.kcal,
    protein: d.proteinOverride ?? suggestedProtein,
    estimate: d.goal === 'maintain' ? null : estimatedDate(d.weightKg, d.goalWeightKg, target.appliedPace, today),
  };
}
