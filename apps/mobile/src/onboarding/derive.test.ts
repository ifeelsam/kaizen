import { describe, expect, it } from 'vitest';
import { derive, type Draft } from './derive';

const draft: Draft = {
  sex: 'male', ageYears: 30, heightCm: 180, weightKg: 80,
  goal: 'lose', goalWeightKg: 74, paceKgPerWeek: 0.5, activity: 'moderate',
  kcalOverride: null, proteinOverride: null,
};

describe('derive', () => {
  it('suggests calories and protein from the answers', () => {
    const d = derive(draft, '2026-12-14')!;
    expect(d.maintenance).toBe(2759);
    expect(d.kcal).toBe(2210);
    expect(d.protein).toBe(160);
    expect(d.suggestedKcal).toBe(2210);
  });

  it('lets the user override either number without touching the suggestion', () => {
    const d = derive({ ...draft, kcalOverride: 2000, proteinOverride: 170 }, '2026-12-14')!;
    expect([d.kcal, d.protein]).toEqual([2000, 170]);
    expect([d.suggestedKcal, d.suggestedProtein]).toEqual([2210, 160]);
  });

  it('follows a changed activity level', () => {
    expect(derive({ ...draft, activity: 'sedentary' }, '2026-12-14')!.maintenance).toBe(2136);
  });

  it('estimates the goal date at the pace the calories really give', () => {
    // 6 kg at 0.5 kg/week = 12 weeks = 84 days
    expect(derive(draft, '2026-12-14')!.estimate).toBe('2027-03-08');
  });

  it('has no estimate for maintain, and ignores a stale pace', () => {
    const d = derive({ ...draft, goal: 'maintain', paceKgPerWeek: 0.5 }, '2026-12-14')!;
    expect(d.estimate).toBeNull();
    expect(d.kcal).toBe(d.maintenance);
  });

  it('is null until sex and goal are chosen', () => {
    expect(derive({ ...draft, sex: null }, '2026-12-14')).toBeNull();
    expect(derive({ ...draft, goal: null }, '2026-12-14')).toBeNull();
  });

  it('reports when the safety floor slowed the pace', () => {
    const d = derive({ ...draft, sex: 'female', weightKg: 52, heightCm: 155, ageYears: 40, goalWeightKg: 48, paceKgPerWeek: 0.5, activity: 'sedentary' }, '2026-12-14')!;
    expect(d.target.clamped).toBe(true);
    expect(d.kcal).toBe(1200);
  });
});
