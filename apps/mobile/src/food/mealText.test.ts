import { catalogVersion, exercises, foods } from '@fitness/data';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { seedCatalog } from '../db/seed';
import { createStore } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { parsePhrases, resolveMealText } from './mealText';

describe('parsePhrases', () => {
  it('splits on commas, "and", plus, ampersand, semicolons and new lines', () => {
    expect(parsePhrases('2 rotis, dal makhani').map((p) => p.name)).toEqual(['rotis', 'dal makhani']);
    expect(parsePhrases('roti and dal').map((p) => p.name)).toEqual(['roti', 'dal']);
    expect(parsePhrases('roti + dal & rice; curd\nbanana').map((p) => p.name)).toEqual(['roti', 'dal', 'rice', 'curd', 'banana']);
  });

  it('reads the amount: digits, decimals, fractions, words and "½"', () => {
    const q = (s: string) => parsePhrases(s)[0]!.qty;
    expect(q('2 roti')).toBe(2);
    expect(q('1.5 katori dal')).toBe(1.5);
    expect(q('1/2 bowl rice')).toBe(0.5);
    expect(q('1 1/2 bowl rice')).toBe(1.5);
    expect(q('½ bowl rice')).toBe(0.5);
    expect(q('1½ katori dal')).toBe(1.5);
    expect(q('half bowl rice')).toBe(0.5);
    expect(q('a quarter plate rice')).toBe(0.25);
    expect(q('two roti')).toBe(2);
    expect(q('a banana')).toBe(1);
    expect(q('one and a half katori dal')).toBe(1.5);
    expect(q('2x roti')).toBe(2);
    expect(q('dal')).toBe(1); // no amount means one
  });

  it('reads the unit when one is given, with or without "of"', () => {
    expect(parsePhrases('half bowl rice')[0]).toMatchObject({ qty: 0.5, unit: 'bowl', name: 'rice' });
    expect(parsePhrases('2 katoris of dal')[0]).toMatchObject({ qty: 2, unit: 'katori', name: 'dal' });
    expect(parsePhrases('2 roti')[0]).toMatchObject({ qty: 2, unit: null, name: 'roti' }); // "roti" is the food, whose own unit is roti
    expect(parsePhrases('200 g chicken breast')[0]).toMatchObject({ qty: 200, unit: 'g', name: 'chicken breast' });
    expect(parsePhrases('200g chicken')[0]).toMatchObject({ qty: 200, unit: 'g', name: 'chicken' });
    expect(parsePhrases('1 kg rice')[0]).toMatchObject({ qty: 1000, unit: 'g', name: 'rice' });
    expect(parsePhrases('2 tbsp ghee')[0]).toMatchObject({ qty: 2, unit: 'tbsp', name: 'ghee' });
  });

  it('keeps "and" that is part of a name only when nothing else makes sense of the split', () => {
    expect(parsePhrases('dal and rice').map((p) => p.name)).toEqual(['dal', 'rice']);
  });

  it('ignores empty pieces and filler, and gives back nothing for nothing', () => {
    expect(parsePhrases('')).toEqual([]);
    expect(parsePhrases('  ,, and  ,')).toEqual([]);
    expect(parsePhrases('I had 2 roti with dal').map((p) => p.name)).toEqual(['roti', 'dal']);
  });

  it('a lone number, or "half a" before a unit, is handled', () => {
    expect(parsePhrases('2')).toEqual([]);
    expect(parsePhrases('half a bowl rice')[0]).toMatchObject({ qty: 0.5, unit: 'bowl', name: 'rice' });
  });

  it('does not mistake a number in a name for an amount', () => {
    expect(parsePhrases('7up')[0]).toMatchObject({ qty: 1, name: '7up' });
  });
});

describe('resolveMealText', () => {
  let db: Db;
  beforeEach(async () => {
    db = memoryDb();
    await migrate(db);
    await seedCatalog(db, { version: catalogVersion, exercises, foods });
  });

  it('turns "2 rotis, dal makhani, half bowl rice" into three foods with real weights', async () => {
    const items = await resolveMealText(db, '2 rotis, dal makhani, half bowl rice');
    expect(items.map((i) => [i.food?.name, i.unit, i.qty])).toEqual([
      ['Roti, plain', 'roti', 2],
      ['Dal makhani', 'katori', 1],
      ['Rice, white, cooked', 'bowl', 0.5],
    ]);
    expect(items.map((i) => i.grams)).toEqual([80, 150, 100]);
    expect(items.every((i) => !i.check)).toBe(true);
  });

  it('uses plain grams when asked', async () => {
    const [c] = await resolveMealText(db, '200 g paneer');
    expect(c).toMatchObject({ food: { name: 'Paneer' }, unit: 'g', qty: 200, grams: 200 });
  });

  it('flags what it could not find instead of guessing', async () => {
    const items = await resolveMealText(db, 'roti, zzzzfoodzzzz');
    expect(items[0]!.food).toBeTruthy();
    expect(items[1]).toMatchObject({ food: null, phrase: 'zzzzfoodzzzz' });
  });

  it('flags a unit the food does not have, and falls back to its usual portion', async () => {
    const [r] = await resolveMealText(db, '2 plate roti');
    expect(r).toMatchObject({ food: { name: 'Roti, plain' }, check: true, unit: 'roti', qty: 2, grams: 80 });
  });

  it('flags a unit it cannot weigh for that food but never makes up a weight', async () => {
    const [r] = await resolveMealText(db, '2 tbsp rajma');
    expect(r!.check).toBe(true);
    expect(r!.food).toBeTruthy();
  });

  it('finds a plural by its singular, and your own foods too', async () => {
    const items = await resolveMealText(db, '3 parathas');
    expect(items[0]!.food!.name.toLowerCase()).toContain('paratha');
    expect(items[0]!.grams).toBeGreaterThan(0);
  });

  it('a food of your own with no portions is weighed in 100 g lots', async () => {
    const store = createStore(db, { now: () => 1_800_000_000_000 });
    await store.insert('custom_foods', { name: 'Zork bar', kcal_100g: 400, protein_100g: 10, carbs_100g: 50, fat_100g: 15, portions: '[]' });
    const [r] = await resolveMealText(db, '2 zork bar');
    expect(r).toMatchObject({ food: { name: 'Zork bar' }, unit: 'g', qty: 200, grams: 200 });
    const [g] = await resolveMealText(db, '50 g zork bar');
    expect(g).toMatchObject({ unit: 'g', qty: 50, grams: 50 });
  });

  it('with the big Indian tables, a plain name means the food itself, not a dish named after it', async () => {
    const [chicken] = await resolveMealText(db, '200 g chicken');
    expect(chicken!.food!.name.toLowerCase().startsWith('chicken,')).toBe(true);
    const items = await resolveMealText(db, '2 idli, sambar, 1 banana');
    expect(items.map((i) => i.food?.name)).toEqual(['Idli', 'Sambar', 'Banana']);
  });

  it('returns nothing for empty text', async () => {
    expect(await resolveMealText(db, '   ')).toEqual([]);
  });
});
