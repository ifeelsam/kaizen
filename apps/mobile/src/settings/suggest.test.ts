import { bmr, dailyKcalTarget, maintenanceKcal, proteinTarget } from '@fitness/stats';
import { describe, expect, it } from 'vitest';
import { suggestTargets } from './suggest';

const base = { sex: 'male' as const, birthDate: '1996-07-01', heightCm: 180, activity: 'moderate' as const, goal: 'lose' as const, paceKgPerWeek: 0.5 };

describe('suggestTargets', () => {
  it('works out calories and protein from the profile and the current weight', () => {
    const r = suggestTargets({ ...base, weightKg: 80, today: '2026-12-14' })!;
    const maintenance = maintenanceKcal({ sex: 'male', weightKg: 80, heightCm: 180, ageYears: 30 }, 'moderate');
    expect(r.maintenance).toBe(maintenance);
    expect(r.kcal).toBe(dailyKcalTarget({ maintenance, goal: 'lose', paceKgPerWeek: 0.5, sex: 'male' }).kcal);
    expect(r.protein).toBe(proteinTarget('lose', 80));
    expect(bmr({ sex: 'male', weightKg: 80, heightCm: 180, ageYears: 30 })).toBe(1780);
  });

  it('uses the age on the day, not the age when you signed up', () => {
    const young = suggestTargets({ ...base, weightKg: 80, today: '2026-06-30' })!;
    const older = suggestTargets({ ...base, weightKg: 80, today: '2026-07-02' })!;
    expect(young.maintenance).toBeGreaterThan(older.maintenance); // a year older burns a little less
  });

  it('follows a changed weight and a changed goal', () => {
    const heavy = suggestTargets({ ...base, weightKg: 90, today: '2026-12-14' })!;
    const light = suggestTargets({ ...base, weightKg: 80, today: '2026-12-14' })!;
    expect(heavy.kcal).toBeGreaterThan(light.kcal);
    const keep = suggestTargets({ ...base, goal: 'maintain', paceKgPerWeek: 0, weightKg: 80, today: '2026-12-14' })!;
    expect(keep.kcal).toBe(keep.maintenance);
  });

  it('is null when the profile is missing what it needs', () => {
    expect(suggestTargets({ ...base, birthDate: null, weightKg: 80, today: '2026-12-14' })).toBeNull();
    expect(suggestTargets({ ...base, heightCm: null, weightKg: 80, today: '2026-12-14' })).toBeNull();
    expect(suggestTargets({ ...base, sex: null, weightKg: 80, today: '2026-12-14' })).toBeNull();
    expect(suggestTargets({ ...base, weightKg: null, today: '2026-12-14' })).toBeNull();
  });

  it('says when the safety floor held the pace back', () => {
    const r = suggestTargets({ sex: 'female', birthDate: '1986-01-01', heightCm: 155, activity: 'sedentary', goal: 'lose', paceKgPerWeek: 1, weightKg: 52, today: '2026-12-14' })!;
    expect(r.clamped).toBe(true);
    expect(r.kcal).toBe(1200);
  });
});
