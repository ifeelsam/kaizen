import type { Food } from '@fitness/data';
import { describe, expect, it } from 'vitest';
import { defaultPortion, defaultSlot, fmtQty, portionLabel, portionStep, rankFoods, scaleFood } from './portions';

const food = (name: string, extra: Partial<Food> = {}): Food => ({ id: name, name, category: 'x', kcal100: 297, protein100: 9.8, carbs100: 52, fat100: 3.7, portions: [{ unit: 'roti', grams: 40 }], ...extra });

describe('scaleFood', () => {
  it('scales per-100 g numbers to the grams eaten, to one decimal', () => {
    expect(scaleFood(food('Roti'), 40)).toEqual({ kcal: 118.8, protein: 3.9, carbs: 20.8, fat: 1.5 });
    expect(scaleFood(food('Roti'), 100)).toEqual({ kcal: 297, protein: 9.8, carbs: 52, fat: 3.7 });
    expect(scaleFood(food('Roti'), 0)).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
  });
});

describe('portionStep', () => {
  it('counts whole pieces, halves vessels, tens of grams', () => {
    expect(portionStep('roti')).toBe(1);
    expect(portionStep('egg')).toBe(1);
    expect(portionStep('katori')).toBe(0.5);
    expect(portionStep('bowl')).toBe(0.5);
    expect(portionStep('glass')).toBe(0.5);
    expect(portionStep('g')).toBe(10);
  });
});

describe('fmtQty and portionLabel', () => {
  it('shows halves as ½', () => {
    expect(fmtQty(0.5)).toBe('½');
    expect(fmtQty(1)).toBe('1');
    expect(fmtQty(1.5)).toBe('1½');
    expect(fmtQty(2.5)).toBe('2½');
    expect(fmtQty(120)).toBe('120');
  });
  it('pluralises the unit above one, but not grams', () => {
    expect(portionLabel(1, 'roti')).toBe('1 roti');
    expect(portionLabel(2, 'roti')).toBe('2 rotis');
    expect(portionLabel(1.5, 'katori')).toBe('1½ katoris');
    expect(portionLabel(2, 'glass')).toBe('2 glasses');
    expect(portionLabel(0.5, 'bowl')).toBe('½ bowl');
    expect(portionLabel(150, 'g')).toBe('150 g');
  });
});

describe('defaultPortion', () => {
  it('is one of the first listed portion', () => {
    expect(defaultPortion(food('Roti'))).toEqual({ unit: 'roti', grams: 40, qty: 1 });
  });
  it('is 100 g when the food has no portions', () => {
    expect(defaultPortion(food('Mystery', { portions: [] }))).toEqual({ unit: 'g', grams: 1, qty: 100 });
  });
});

describe('defaultSlot', () => {
  it('follows the hour of the day, and late night still counts as dinner', () => {
    expect(defaultSlot(8)).toBe('breakfast');
    expect(defaultSlot(13)).toBe('lunch');
    expect(defaultSlot(16)).toBe('snack');
    expect(defaultSlot(21)).toBe('dinner');
    expect(defaultSlot(1)).toBe('dinner');
    expect(defaultSlot(10)).toBe('breakfast');
    expect(defaultSlot(11)).toBe('lunch');
  });
});

describe('rankFoods', () => {
  const list = [food('Chicken curry'), food('Rice, white, cooked'), food('Dal fry'), food('Rice, brown, cooked'), food('Rice'), food('Curd rice'), food('Roti, plain')];
  it('puts exact and prefix matches first, then word starts, then contains', () => {
    expect(rankFoods('rice', list).map((f) => f.name)).toEqual(['Rice', 'Rice, brown, cooked', 'Rice, white, cooked', 'Curd rice']);
  });
  it('with a big list, the everyday curated food and the "Rice, ..." style name lead over shorter dishes', () => {
    const big = [
      { name: 'Rice upma', id: 'indb-asc300' },
      { name: 'Rice, raw, milled', id: 'ifct-a020' },
      { name: 'Rice, white, cooked', id: 'food-rice-white-cooked' },
      { name: 'Rice idli', id: 'indb-asc301' },
      { name: 'My rice', id: 'abc', source: 'custom' as const },
    ];
    expect(rankFoods('rice', big).map((f) => f.name)).toEqual(['Rice, white, cooked', 'Rice, raw, milled', 'Rice idli', 'Rice upma', 'My rice']);
  });
  it('your own foods come before the curated ones when the match is as good', () => {
    const own = [{ name: 'Rice, white, cooked', id: 'food-rice-white-cooked' }, { name: 'Rice, mine', id: 'u1', source: 'custom' as const }];
    expect(rankFoods('rice', own).map((f) => f.name)).toEqual(['Rice, mine', 'Rice, white, cooked']);
  });
  it('needs every typed word, in any order', () => {
    expect(rankFoods('cooked white', list).map((f) => f.name)).toEqual(['Rice, white, cooked']);
  });
  it('ignores case and surrounding spaces', () => {
    expect(rankFoods('  ROTI ', list).map((f) => f.name)).toEqual(['Roti, plain']);
  });
  it('matches inside a word', () => {
    expect(rankFoods('urry', list).map((f) => f.name)).toEqual(['Chicken curry']);
  });
  it('returns nothing for an empty query or no match', () => {
    expect(rankFoods('', list)).toEqual([]);
    expect(rankFoods('pizza', list)).toEqual([]);
  });
  it('respects the limit', () => {
    expect(rankFoods('r', list, 2).length).toBe(2);
  });
});
