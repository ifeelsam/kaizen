import { describe, expect, it } from 'vitest';
import { labelToFood } from './label';

const base = { name: 'Digestive biscuits', kcal: 0, protein: 0, carbs: 0, fat: 0 };

describe('labelToFood', () => {
  it('per 100 g is taken as it is', () => {
    expect(labelToFood({ ...base, basis: 'per100', kcal: 471, protein: 6.8, carbs: 62, fat: 20, servingGrams: null })).toEqual({
      name: 'Digestive biscuits', kcal100: 471, protein100: 6.8, carbs100: 62, fat100: 20, portions: [],
    });
  });

  it('per serving is scaled to 100 g, and the serving becomes a portion you can log', () => {
    const f = labelToFood({ ...base, basis: 'perServing', kcal: 71, protein: 1, carbs: 9.3, fat: 3, servingGrams: 15 });
    expect(f.kcal100).toBeCloseTo(473.3, 1);
    expect(f.protein100).toBeCloseTo(6.7, 1);
    expect(f.carbs100).toBeCloseTo(62, 1);
    expect(f.fat100).toBeCloseTo(20, 1);
    expect(f.portions).toEqual([{ unit: 'serving', grams: 15 }]);
  });

  it('per 100 g can still come with a serving size from the pack', () => {
    const f = labelToFood({ ...base, basis: 'per100', kcal: 500, protein: 5, carbs: 60, fat: 25, servingGrams: 30 });
    expect(f.portions).toEqual([{ unit: 'serving', grams: 30 }]);
    expect(f.kcal100).toBe(500);
  });

  it('a per-serving label needs the serving size, and it must make sense', () => {
    expect(() => labelToFood({ ...base, basis: 'perServing', kcal: 71, protein: 1, carbs: 9, fat: 3, servingGrams: null })).toThrow(/serving size/i);
    expect(() => labelToFood({ ...base, basis: 'perServing', kcal: 71, protein: 1, carbs: 9, fat: 3, servingGrams: 0 })).toThrow(/serving size/i);
    expect(() => labelToFood({ ...base, basis: 'perServing', kcal: 71, protein: 1, carbs: 9, fat: 3, servingGrams: 9999 })).toThrow(/serving size/i);
  });

  it('rejects numbers that are not numbers, or cannot be on a label', () => {
    expect(() => labelToFood({ ...base, basis: 'per100', kcal: Number.NaN, protein: 1, carbs: 1, fat: 1, servingGrams: null })).toThrow(/calories/i);
    expect(() => labelToFood({ ...base, basis: 'per100', kcal: -5, protein: 1, carbs: 1, fat: 1, servingGrams: null })).toThrow(/calories/i);
    expect(() => labelToFood({ ...base, basis: 'per100', kcal: 100, protein: 60, carbs: 60, fat: 10, servingGrams: null })).toThrow(/100 g/);
  });

  it('keeps the name as typed, trimmed, and needs one', () => {
    expect(labelToFood({ ...base, name: '  Oats  ', basis: 'per100', kcal: 380, protein: 13, carbs: 67, fat: 7, servingGrams: null }).name).toBe('Oats');
    expect(() => labelToFood({ ...base, name: '  ', basis: 'per100', kcal: 380, protein: 13, carbs: 67, fat: 7, servingGrams: null })).toThrow(/name/i);
  });

  it('rounds scaled numbers to one decimal', () => {
    const f = labelToFood({ ...base, basis: 'perServing', kcal: 100, protein: 3, carbs: 13, fat: 4, servingGrams: 30 });
    expect(f.kcal100).toBe(333.3);
    expect(f.protein100).toBe(10);
  });
});
