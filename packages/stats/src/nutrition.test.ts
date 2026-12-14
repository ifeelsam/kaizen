import { describe, expect, it } from 'vitest';
import { addNutrition, ringFraction, sumNutrition } from './nutrition';

const n = (kcal: number, protein: number, carbs = 0, fat = 0) => ({ kcal, protein, carbs, fat });

describe('sumNutrition', () => {
  it('adds every field', () => {
    expect(sumNutrition([n(120, 3, 20, 2), n(230, 9, 14, 7)])).toEqual(n(350, 12, 34, 9));
  });
  it('is zero for nothing', () => {
    expect(sumNutrition([])).toEqual(n(0, 0));
  });
  it('does not drift on fractions: rounds to one decimal', () => {
    expect(sumNutrition([n(0.1, 0.1), n(0.2, 0.2)])).toEqual(n(0.3, 0.3));
  });
});

describe('addNutrition', () => {
  it('adds two', () => {
    expect(addNutrition(n(1, 2, 3, 4), n(10, 20, 30, 40))).toEqual(n(11, 22, 33, 44));
  });
});

describe('ringFraction', () => {
  it('is the share of the target, from 0 to 1', () => {
    expect(ringFraction(1330, 2290)).toBeCloseTo(0.5808, 3);
    expect(ringFraction(0, 2290)).toBe(0);
  });
  it('stops at a full ring when over the target', () => {
    expect(ringFraction(3000, 2290)).toBe(1);
  });
  it('is empty when there is no usable target, rather than dividing by zero', () => {
    expect(ringFraction(500, 0)).toBe(0);
    expect(ringFraction(500, null)).toBe(0);
    expect(ringFraction(-5, 100)).toBe(0);
  });
});
