import { describe, expect, it } from 'vitest';
import { foods } from './index';
import { ifctFoods, indbFoods, mergeCatalog, parseCsv } from './sources/convert.mjs';

describe('Indian food tables', () => {
  const CSV = 'code,name,group,energy_kj,fat_g,carb_g,protein_g\nA001,"Amaranth seed, black",Cereals and Millets,1490,5.74,59.98,14.59\nE039,"Mango, ripe, kesar",Fruits,231,0.57,11.36,0.54\nX1,Nothing,Fruits,,1,1,1\nA002,Rice boiled,Cereals and Millets,500,0.5,28,2.7\n';

  it('reads quoted csv fields with commas and quotes in them', () => {
    expect(parseCsv('a,b\n"x, y",z\n"say ""hi""",2\n')).toEqual([['a', 'b'], ['x, y', 'z'], ['say "hi"', '2']]);
    expect(parseCsv('a,b\r\n1,2\r\n')).toEqual([['a', 'b'], ['1', '2']]);
  });

  it('turns IFCT rows into foods: kilojoules to kcal, raw grains and meats say so, rows with no energy are left out', () => {
    const f = ifctFoods(CSV);
    expect(f.map((x) => x.id)).toEqual(['ifct-a001', 'ifct-e039', 'ifct-a002']);
    expect(f[0]).toMatchObject({ name: 'Amaranth seed, black, raw', category: 'cereals and millets', kcal100: 356.1, protein100: 14.6, carbs100: 60, fat100: 5.7, portions: [] });
    expect(f[1]!.name).toBe('Mango, ripe, kesar'); // fruit: as eaten
    expect(f[2]!.name).toBe('Rice boiled'); // already says how it is cooked
  });

  const row = (over: Record<string, unknown> = {}) => ({ code: 'ASC001', name: ' Hot tea ', source: 'asc_manual', kcal: 16, protein: 0.4, carbs: 2.6, fat: 0.5, unit: 'Tea Cup', serving_kcal: 34, serving_carb: 5.4, serving_protein: 0.8, serving_fat: 1.1, ...over });

  it('turns INDB rows into dishes with their household serving worked out in grams', () => {
    const [f] = indbFoods([row()]);
    expect(f).toMatchObject({ id: 'indb-asc001', name: 'Hot tea', category: 'dish', kcal100: 16, portions: [{ unit: 'tea cup', grams: 213 }] });
  });

  it('leaves out the serving when there is no unit, or its weight cannot be worked out or is absurd', () => {
    expect(indbFoods([row({ unit: null })])[0]!.portions).toEqual([]);
    expect(indbFoods([row({ serving_kcal: null, serving_carb: null, serving_protein: null, serving_fat: null })])[0]!.portions).toEqual([]);
    expect(indbFoods([row({ serving_kcal: 5000 })])[0]!.portions).toEqual([]); // 31 kg
  });

  it('works the serving out from carbs when energy is too small to trust', () => {
    const [f] = indbFoods([row({ kcal: 2, serving_kcal: 1, carbs: 10, serving_carb: 15 })]);
    expect(f!.portions).toEqual([{ unit: 'tea cup', grams: 150 }]);
  });

  it('drops rows with no name or no numbers', () => {
    expect(indbFoods([row({ name: ' ' }), row({ kcal: null }), row({ protein: null }), row({ code: 'B', kcal: -1 })])).toEqual([]);
  });

  it('merges lists keeping the first food when two share a name or an id', () => {
    const a = [{ id: 'food-roti', name: 'Roti, plain', category: 'x', kcal100: 1, protein100: 1, carbs100: 1, fat100: 1, portions: [] }];
    const b = [{ ...a[0]!, id: 'ifct-1', name: 'roti, PLAIN', kcal100: 2 }, { ...a[0]!, id: 'ifct-2', name: 'Bajra' }, { ...a[0]!, id: 'ifct-2', name: 'Other' }];
    const m = mergeCatalog(a, b);
    expect(m.map((x) => x.id)).toEqual(['food-roti', 'ifct-2']);
    expect(m[0]!.kcal100).toBe(1);
  });
});

describe('the whole food catalog', () => {
  it('holds the hand-written foods and both Indian tables, with unique ids and names', () => {
    expect(foods.length).toBeGreaterThan(1400);
    expect(new Set(foods.map((f) => f.id)).size).toBe(foods.length);
    expect(new Set(foods.map((f) => f.name.toLowerCase())).size).toBe(foods.length);
    expect(foods.some((f) => f.id.startsWith('ifct-'))).toBe(true);
    expect(foods.some((f) => f.id.startsWith('indb-'))).toBe(true);
    expect(foods.some((f) => f.id.startsWith('food-'))).toBe(true);
  });

  it('keeps every food within what a food can be, and every portion a real weight', () => {
    for (const f of foods) {
      expect(f.name.length, f.id).toBeGreaterThan(0);
      expect(f.name.length, f.id).toBeLessThanOrEqual(80);
      expect(f.kcal100, f.id).toBeGreaterThanOrEqual(0);
      expect(f.kcal100, f.id).toBeLessThanOrEqual(900);
      for (const n of [f.protein100, f.carbs100, f.fat100]) expect(n, f.id).toBeGreaterThanOrEqual(0);
      expect(f.protein100 + f.carbs100 + f.fat100, f.id).toBeLessThanOrEqual(101);
      for (const p of f.portions) {
        expect(p.unit.length, f.id).toBeGreaterThan(0);
        expect(p.grams, f.id).toBeGreaterThan(0);
        expect(p.grams, f.id).toBeLessThanOrEqual(2000);
      }
    }
  });

  it('keeps the everyday foods first: the hand-written ones lead, and roti is still the one by hand', () => {
    expect(foods[0]!.id.startsWith('food-')).toBe(true);
    expect(foods.find((f) => f.name === 'Roti, plain')!.id).toBe('food-roti-plain');
  });
});
