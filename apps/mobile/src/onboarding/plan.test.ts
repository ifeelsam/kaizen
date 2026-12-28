import { templates } from '@fitness/data';
import { describe, expect, it } from 'vitest';
import { chosenTemplate, initial, problem, sessions, splitName, splitOptions, targets, toAnswers, weeksToGoal, type Draft } from './plan';

const SUN = '2026-12-27';
const d = (p: Partial<Draft> = {}): Draft => ({ ...initial, ...p });

describe('splits', () => {
  it('offers 3 days in a full gym the five splits, recommended first', () => {
    expect(splitOptions(d()).map(splitName)).toEqual(['Full body', 'Upper / Lower', 'Push / Pull / Legs', 'Strength A / B', 'Muscle groups']);
    expect(splitOptions(d())[0]!.recommended).toBe(true);
  });

  it('leaves out heavy strength work with no weights', () => {
    expect(splitOptions(d({ equipment: 'bodyweight' })).map((t) => t.type)).not.toContain('strength');
  });

  it('never shows two splits with the same name for one number of days', () => {
    for (const n of [2, 3, 4, 5, 6]) {
      const names = splitOptions(d({ days: Array.from({ length: n }, (_, i) => i) })).map(splitName);
      expect(new Set(names).size, `${n} days`).toBe(names.length);
    }
  });

  it('falls back to the recommended split when the chosen one does not fit the days or equipment any more', () => {
    expect(chosenTemplate(d({ split: 'ppl-3' }))!.id).toBe('ppl-3');
    expect(chosenTemplate(d({ split: 'ppl-3', days: [0, 1, 3, 4] }))!.id).toBe('upper-lower-4');
    expect(chosenTemplate(d({ split: 'strength-3', equipment: 'bodyweight' }))!.id).toBe('fullbody-3');
    expect(chosenTemplate(d({ days: [0] }))).toBeNull();
  });
});

describe('sessions', () => {
  it('starts on the next training day and dates every workout', () => {
    expect(sessions(d(), SUN).map((s) => [s.name, s.weekday, s.date])).toEqual([
      ['Full body A', 0, '2026-12-28'],
      ['Full body B', 2, '2026-12-30'],
      ['Full body C', 4, '2027-01-01'],
    ]);
  });

  it('puts the days before a later first workout into the week after', () => {
    expect(sessions(d({ first: 4 }), SUN).map((s) => [s.name, s.date])).toEqual([
      ['Full body A', '2027-01-01'],
      ['Full body B', '2027-01-04'],
      ['Full body C', '2027-01-06'],
    ]);
  });

  it('ignores a first day that is no longer a training day, and starts today when today is one', () => {
    expect(sessions(d({ first: 5 }), SUN)[0]!.date).toBe('2026-12-28');
    expect(sessions(d({ days: [6, 2] }), SUN)[0]!.date).toBe(SUN);
  });

  it('has the real exercises, fewer sets in a shorter session', () => {
    const sets = (minutes: number) => sessions(d({ minutes }), SUN)[0]!.exercises.reduce((n, e) => n + e.sets, 0);
    expect(sessions(d(), SUN)[0]!.exercises.length).toBeGreaterThanOrEqual(3);
    expect(sets(30)).toBeLessThan(sets(60));
  });
});

describe('targets', () => {
  it('suggests from weight, goal and pace until a number is typed over', () => {
    expect(targets(d())).toEqual({ kcal: 2500, protein: 125 });
    expect(targets(d({ goal: 'lose', goalKg: 65, paceKg: 0.5 }))).toEqual({ kcal: 1700, protein: 140 });
    expect(targets(d({ goal: 'maintain' }))).toEqual({ kcal: 2250, protein: 110 });
    expect(targets(d({ kcal: 2800, protein: 150 }))).toEqual({ kcal: 2800, protein: 150 });
  });

  it('never suggests fewer than 1500 kcal to someone above that, nor more than they burn', () => {
    expect(targets(d({ goal: 'lose', weightKg: 52, goalKg: 48, paceKg: 0.5 })).kcal).toBe(1500);
    expect(targets(d({ goal: 'lose', weightKg: 40, goalKg: 38, paceKg: 0.5 })).kcal).toBe(1300);
  });
});

describe('weeksToGoal', () => {
  it('is the gap over the pace, rounded up', () => {
    expect(weeksToGoal(d())).toBe(12);
    expect(weeksToGoal(d({ goalKg: 70.05 }))).toBe(1);
    expect(weeksToGoal(d({ goal: 'maintain' }))).toBeNull();
  });

  it('uses the slower pace the calorie floor allows, and is null when there is no deficit left', () => {
    // 52 kg: 1664 maintenance, floor 1500 -> 164 kcal a day, 0.149 kg a week, 4 kg -> 27 weeks
    expect(weeksToGoal(d({ goal: 'lose', weightKg: 52, goalKg: 48, paceKg: 0.5 }))).toBe(27);
    expect(weeksToGoal(d({ goal: 'lose', weightKg: 40, goalKg: 38, paceKg: 0.5 }))).toBeNull();
  });
});

describe('problem', () => {
  it('is null for the starting numbers', () => expect(problem(d())).toBeNull());
  it.each([
    [{ weightKg: NaN }, /number in each/],
    [{ weightKg: 20 }, /30 to 300 kg/],
    [{ goalKg: 70 }, /higher goal/],
    [{ goal: 'lose' }, /lower goal/],
    [{ kcal: 300 }, /800 to 6,000/],
    [{ protein: 900 }, /500 g/],
    [{ steps: 10 }, /1,000 to 50,000/],
    [{ units: 'imperial', weightKg: 20 }, /66 to 661 lb/],
  ] as [Partial<Draft>, RegExp][])('%j', (p, msg) => expect(problem(d(p))).toMatch(msg));
  it('does not care about the goal weight when maintaining, or about any number when nutrition is off', () => {
    expect(problem(d({ goal: 'maintain', goalKg: 1 }))).toBeNull();
    expect(problem(d({ food: false, weightKg: NaN }))).toBeNull();
  });
});

describe('toAnswers', () => {
  it('fills in every answer', () => {
    expect(toAnswers(d({ reminder: true }), SUN)).toEqual({
      weightKg: 70, goal: 'gain', goalWeightKg: 73, paceKgPerWeek: 0.25, kcalTarget: 2500, proteinG: 125, stepsTarget: 5000, units: 'metric',
      experience: 'beginner', daysPerWeek: 3, minutesPerSession: 45, equipment: 'gym', templateId: 'fullbody-3', weekdays: [0, 2, 4], startWeekday: 0, reminderTime: '18:30',
    });
  });

  it('leaves body and food numbers out with nutrition off, and the goal weight out when maintaining', () => {
    expect(toAnswers(d({ food: false }), SUN)).toMatchObject({ weightKg: null, goalWeightKg: null, paceKgPerWeek: 0, kcalTarget: null, proteinG: null, stepsTarget: null, reminderTime: null });
    expect(toAnswers(d({ goal: 'maintain' }), SUN)).toMatchObject({ weightKg: 70, goalWeightKg: null, paceKgPerWeek: 0 });
  });

  it('has the template of the split that is really used', () => {
    expect(templates.some((t) => t.id === toAnswers(d({ days: [0, 1, 2, 3, 4, 5], split: 'ppl-3' }), SUN).templateId)).toBe(true);
    expect(toAnswers(d({ days: [0, 1, 2, 3, 4, 5], split: 'ppl-3' }), SUN).templateId).toBe('ppl-6');
  });
});
