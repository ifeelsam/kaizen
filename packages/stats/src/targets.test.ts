import { describe, expect, it } from 'vitest';
import { ACTIVITY_FACTOR, bmr, dailyKcalTarget, estimatedDate, maintenanceKcal, paceOptions, proteinTarget, maintenanceFromWeight } from './targets';

const man = { sex: 'male', weightKg: 80, heightCm: 180, ageYears: 30 } as const;
const woman = { sex: 'female', weightKg: 60, heightCm: 165, ageYears: 28 } as const;

describe('bmr (Mifflin–St Jeor)', () => {
  it('male: 10w + 6.25h - 5a + 5', () => {
    expect(bmr(man)).toBe(1780);
  });
  it('female: 10w + 6.25h - 5a - 161', () => {
    expect(bmr(woman)).toBeCloseTo(600 + 1031.25 - 140 - 161, 5);
  });
});

describe('maintenanceKcal', () => {
  it('multiplies by the activity factor and rounds', () => {
    expect(maintenanceKcal(man, 'moderate')).toBe(Math.round(1780 * 1.55));
    expect(maintenanceKcal(man, 'sedentary')).toBe(Math.round(1780 * 1.2));
  });
  it('uses the standard four factors', () => {
    expect(ACTIVITY_FACTOR).toEqual({ sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725 });
  });
});

describe('dailyKcalTarget', () => {
  it('lose: 0.5 kg a week is about 550 kcal a day under maintenance, rounded to 10', () => {
    const r = dailyKcalTarget({ maintenance: 2760, goal: 'lose', paceKgPerWeek: 0.5, sex: 'male' });
    expect(r).toEqual({ kcal: 2210, clamped: false, appliedPace: 0.5 });
  });
  it('gain adds the same way', () => {
    expect(dailyKcalTarget({ maintenance: 2760, goal: 'gain', paceKgPerWeek: 0.25, sex: 'male' }).kcal).toBe(3040);
  });
  it('maintain ignores any pace', () => {
    expect(dailyKcalTarget({ maintenance: 2760, goal: 'maintain', paceKgPerWeek: 0.5, sex: 'male' })).toEqual({ kcal: 2760, clamped: false, appliedPace: 0 });
  });
  it('never goes below 1200 (female) or 1500 (male) and says how fast that really is', () => {
    const f = dailyKcalTarget({ maintenance: 1700, goal: 'lose', paceKgPerWeek: 1, sex: 'female' });
    expect(f.kcal).toBe(1200);
    expect(f.clamped).toBe(true);
    expect(f.appliedPace).toBeCloseTo((500 * 7) / 7700, 5);
    expect(dailyKcalTarget({ maintenance: 1900, goal: 'lose', paceKgPerWeek: 1, sex: 'male' }).kcal).toBe(1500);
  });
  it('a lose goal never ends up above maintenance, even for a small person whose maintenance is under the floor', () => {
    const r = dailyKcalTarget({ maintenance: 1150, goal: 'lose', paceKgPerWeek: 0.5, sex: 'female' });
    expect(r.kcal).toBeLessThanOrEqual(1150);
    expect(r.appliedPace).toBe(0);
  });
});

describe('paceOptions', () => {
  it('lose: capped at 1% of body weight a week', () => {
    expect(paceOptions('lose', 80)).toEqual([0.25, 0.5, 0.75]);
    expect(paceOptions('lose', 100)).toEqual([0.25, 0.5, 0.75, 1]);
    expect(paceOptions('lose', 45)).toEqual([0.25]);
  });
  it('always offers at least the slowest pace', () => {
    expect(paceOptions('lose', 20)).toEqual([0.25]);
  });
  it('gain and maintain', () => {
    expect(paceOptions('gain', 70)).toEqual([0.1, 0.25, 0.5]);
    expect(paceOptions('maintain', 70)).toEqual([0]);
  });
});

describe('proteinTarget', () => {
  it('scales with goal and rounds to 5 g', () => {
    expect(proteinTarget('lose', 80)).toBe(160);
    expect(proteinTarget('gain', 80)).toBe(145);
    expect(proteinTarget('maintain', 80)).toBe(130);
    expect(proteinTarget('lose', 63)).toBe(125);
  });
});

describe('estimatedDate', () => {
  it('rounds the weeks up and counts from the given day', () => {
    // 10 kg at 0.5 kg/week = 20 weeks = 140 days
    expect(estimatedDate(80, 70, 0.5, '2026-12-14')).toBe('2027-05-03');
    // 3 kg at 0.5 = 6 weeks; 2.6 kg at 0.5 = 5.2 -> 6 weeks
    expect(estimatedDate(80, 77.4, 0.5, '2026-12-14')).toBe('2027-01-25');
  });
  it('works for gaining', () => {
    expect(estimatedDate(70, 72, 0.25, '2026-12-14')).toBe('2027-02-08');
  });
  it('crosses a leap day', () => {
    expect(estimatedDate(80, 79, 1, '2028-02-20')).toBe('2028-02-27');
    expect(estimatedDate(80, 79.5, 0.25, '2028-02-24')).toBe('2028-03-09');
  });
  it('is null when there is nothing to reach or the pace goes the wrong way', () => {
    expect(estimatedDate(80, 80, 0.5, '2026-12-14')).toBeNull();
    expect(estimatedDate(80, 70, 0, '2026-12-14')).toBeNull();
  });
  it('does not care which way round: pace is a size', () => {
    expect(estimatedDate(70, 80, 0.5, '2026-12-14')).toBe('2027-05-03');
  });
});

describe('maintenanceFromWeight', () => {
  it('is 32 kcal for each kg', () => {
    expect(maintenanceFromWeight(70)).toBe(2240);
    expect(maintenanceFromWeight(82.4)).toBe(2637);
  });
});
