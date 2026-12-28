// Starting targets from onboarding. Pure maths: no React, no database.
// The results are stored on the profile and stay editable; they are not derived live.

import { addDays } from './dates';

export type Sex = 'male' | 'female';
export type Goal = 'lose' | 'maintain' | 'gain';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active';

export interface Body {
  sex: Sex;
  weightKg: number;
  heightCm: number;
  ageYears: number;
}

export const ACTIVITY_FACTOR: Record<ActivityLevel, number> = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725 };

const KCAL_PER_KG = 7700; // energy in 1 kg of body weight change, the usual rule of thumb
const KCAL_FLOOR: Record<Sex, number> = { male: 1500, female: 1200 };

/** Mifflin–St Jeor resting energy, kcal a day. */
export function bmr({ sex, weightKg, heightCm, ageYears }: Body): number {
  return 10 * weightKg + 6.25 * heightCm - 5 * ageYears + (sex === 'male' ? 5 : -161);
}

export function maintenanceKcal(body: Body, activity: ActivityLevel): number {
  return Math.round(bmr(body) * ACTIVITY_FACTOR[activity]);
}

/**
 * Maintenance from body weight alone, 32 kcal per kg: the starting guess when sex, age and height were not asked.
 * What people eat and weigh soon gives a better number (adaptiveMaintenance), and they can edit it.
 */
export const maintenanceFromWeight = (weightKg: number) => Math.round(weightKg * 32);

/** Weekly paces (kg) offered for a goal. Losing is capped at 1% of body weight a week; the slowest pace is always offered. */
export function paceOptions(goal: Goal, weightKg: number): number[] {
  if (goal === 'maintain') return [0];
  if (goal === 'gain') return [0.1, 0.25, 0.5];
  const all = [0.25, 0.5, 0.75, 1];
  return all.filter((p, i) => i === 0 || p <= weightKg * 0.01 + 1e-9);
}

export interface KcalTarget {
  kcal: number;
  /** True when the safety floor limited the deficit. */
  clamped: boolean;
  /** The pace in kg a week the target really gives. */
  appliedPace: number;
}

export function dailyKcalTarget({ maintenance, goal, paceKgPerWeek, sex }: { maintenance: number; goal: Goal; paceKgPerWeek: number; sex: Sex }): KcalTarget {
  if (goal === 'maintain') return { kcal: maintenance, clamped: false, appliedPace: 0 };
  const delta = (paceKgPerWeek * KCAL_PER_KG) / 7;
  if (goal === 'gain') return { kcal: round10(maintenance + delta), clamped: false, appliedPace: paceKgPerWeek };
  // A lose goal never lands above maintenance, so the floor itself is capped at maintenance.
  const floor = Math.min(KCAL_FLOOR[sex], maintenance);
  const wanted = round10(maintenance - delta);
  if (wanted >= floor) return { kcal: wanted, clamped: false, appliedPace: paceKgPerWeek };
  return { kcal: floor, clamped: true, appliedPace: ((maintenance - floor) * 7) / KCAL_PER_KG };
}

const PROTEIN_G_PER_KG: Record<Goal, number> = { lose: 2.0, gain: 1.8, maintain: 1.6 };

export function proteinTarget(goal: Goal, weightKg: number): number {
  return Math.round((weightKg * PROTEIN_G_PER_KG[goal]) / 5) * 5;
}

/** Day the goal weight is reached at a steady pace, as 'YYYY-MM-DD'. Null when there is nothing to reach. */
export function estimatedDate(currentKg: number, goalKg: number, paceKgPerWeek: number, from: string): string | null {
  const gap = Math.abs(goalKg - currentKg);
  if (gap < 1e-9 || paceKgPerWeek <= 0) return null;
  return addDays(from, Math.ceil(gap / paceKgPerWeek - 1e-9) * 7);
}

const round10 = (n: number) => Math.round(n / 10) * 10;
