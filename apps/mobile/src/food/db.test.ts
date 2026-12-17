import { catalogVersion, exercises, foods } from '@fitness/data';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { seedCatalog } from '../db/seed';
import { createStore, type Store } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { createCustomFood, dayTotals, findFoodByBarcode, loadFavourites, loadFood, loadRecent, loadTargets, logMeal, searchFoods, toggleFavourite } from './db';

const T0 = Date.UTC(2026, 11, 14, 19, 0, 0);
let db: Db;
let store: Store;
const all = <T>(sql: string, p: (string | number)[] = []) => db.all<T>(sql, p);

const item = (over: Record<string, unknown> = {}) => ({ foodId: 'food-roti-plain', name: 'Roti, plain', amount: 2, unit: 'roti', grams: 80, kcal: 237.6, protein: 7.8, carbs: 41.6, fat: 3, ...over });

beforeEach(async () => {
  db = memoryDb();
  await migrate(db);
  await seedCatalog(db, { version: catalogVersion, exercises, foods });
  store = createStore(db, { now: () => T0 });
});

describe('searchFoods', () => {
  it('finds catalog foods, best match first, with their portions', async () => {
    const r = await searchFoods(db, 'roti');
    expect(r[0]).toMatchObject({ name: 'Roti, plain', source: 'catalog', kcal100: 297, portions: [{ unit: 'roti', grams: 40 }], favourite: false });
    expect(r.length).toBeGreaterThan(3);
  });

  it('needs every word and ignores case', async () => {
    const r = await searchFoods(db, 'DAL tadka');
    expect(r[0]?.name).toBe('Dal tadka'); // the curated one first; the bigger tables add a few more
  });

  it('is empty for nothing typed or no match', async () => {
    expect(await searchFoods(db, '')).toEqual([]);
    expect(await searchFoods(db, 'zzzz')).toEqual([]);
  });

  it('treats % and _ as plain characters, not wildcards', async () => {
    expect(await searchFoods(db, '%')).toEqual([]);
    expect(await searchFoods(db, '_oti')).toEqual([]);
  });

  it('includes your custom foods, and not deleted ones', async () => {
    const id = await createCustomFood(store, { name: 'Amma dal', kcal100: 110, protein100: 6, carbs100: 15, fat100: 3, portions: [{ unit: 'katori', grams: 170 }] });
    const gone = await createCustomFood(store, { name: 'Old dal', kcal100: 100, protein100: 5, carbs100: 15, fat100: 2, portions: [] });
    await store.remove('custom_foods', gone);
    const r = await searchFoods(db, 'dal');
    expect(r.find((f) => f.id === id)).toMatchObject({ source: 'custom', name: 'Amma dal', portions: [{ unit: 'katori', grams: 170 }] });
    expect(r.find((f) => f.id === gone)).toBeUndefined();
  });

  it('marks favourites', async () => {
    await toggleFavourite(db, store, 'food-dal-tadka');
    const r = await searchFoods(db, 'dal tadka');
    expect(r[0]!.favourite).toBe(true);
  });
});

describe('favourites', () => {
  it('toggles on and off and on again, never duplicating a food', async () => {
    expect(await toggleFavourite(db, store, 'food-dal-tadka')).toBe(true);
    expect((await loadFavourites(db)).map((f) => f.name)).toEqual(['Dal tadka']);
    expect(await toggleFavourite(db, store, 'food-dal-tadka')).toBe(false);
    expect(await loadFavourites(db)).toEqual([]);
    expect(await toggleFavourite(db, store, 'food-dal-tadka')).toBe(true);
    expect((await all('SELECT 1 FROM food_favourites WHERE deleted = 0')).length).toBe(1);
  });

  it('lists catalog and custom favourites by name, and queues each change for sync', async () => {
    const custom = await createCustomFood(store, { name: 'Amma dal', kcal100: 110, protein100: 6, carbs100: 15, fat100: 3, portions: [] });
    await toggleFavourite(db, store, 'food-roti-plain');
    await toggleFavourite(db, store, custom);
    expect((await loadFavourites(db)).map((f) => f.name)).toEqual(['Amma dal', 'Roti, plain']);
    expect((await all("SELECT 1 FROM outbox WHERE table_name = 'food_favourites'")).length).toBe(2);
  });

  it('skips a favourite whose food no longer exists', async () => {
    const custom = await createCustomFood(store, { name: 'Temp', kcal100: 10, protein100: 1, carbs100: 1, fat100: 0, portions: [] });
    await toggleFavourite(db, store, custom);
    await store.remove('custom_foods', custom);
    expect(await loadFavourites(db)).toEqual([]);
  });
});

describe('createCustomFood', () => {
  it('stores the food and queues it for sync', async () => {
    const id = await createCustomFood(store, { name: '  Amma dal  ', kcal100: 110, protein100: 6, carbs100: 15, fat100: 3, portions: [{ unit: 'katori', grams: 170 }] });
    expect((await all<{ name: string; portions: string }>('SELECT name, portions FROM custom_foods WHERE id = ?', [id]))[0]).toEqual({ name: 'Amma dal', portions: '[{"unit":"katori","grams":170}]' });
    expect((await all('SELECT 1 FROM outbox WHERE row_id = ?', [id])).length).toBe(1);
  });

  it.each([
    ['no name', { name: '   ' }, /name/],
    ['negative calories', { kcal100: -1 }, /calories/],
    ['more than 900 kcal per 100 g', { kcal100: 1200 }, /calories/],
    ['NaN protein', { protein100: Number.NaN }, /protein/],
    ['macros over 100 g', { protein100: 60, carbs100: 60 }, /100 g/],
    ['a portion of 0 g', { portions: [{ unit: 'bowl', grams: 0 }] }, /portion/],
    ['a portion with no name', { portions: [{ unit: ' ', grams: 100 }] }, /portion/],
    ['the same portion twice', { portions: [{ unit: 'bowl', grams: 100 }, { unit: 'bowl', grams: 150 }] }, /portion/],
  ] as [string, Record<string, unknown>, RegExp][])('rejects %s', async (_n, patch, msg) => {
    await expect(createCustomFood(store, { name: 'X', kcal100: 100, protein100: 5, carbs100: 10, fat100: 2, portions: [], ...patch } as never)).rejects.toThrow(msg);
    expect(await all('SELECT 1 FROM custom_foods')).toEqual([]);
  });
});

describe('logMeal', () => {
  it('writes the meal and its items in order and queues them', async () => {
    const id = await logMeal(store, { date: '2026-12-14', eatenAt: T0, slot: 'dinner', items: [item(), item({ foodId: 'food-dal-tadka', name: 'Dal tadka', amount: 1, unit: 'katori', grams: 150, kcal: 180, protein: 9, carbs: 22.5, fat: 6 })] });
    expect((await all('SELECT date, eaten_at, slot FROM meals WHERE id = ?', [id]))[0]).toEqual({ date: '2026-12-14', eaten_at: T0, slot: 'dinner' });
    const items = await all<{ position: number; name: string; amount: number; unit: string; grams: number; kcal: number }>('SELECT position, name, amount, unit, grams, kcal FROM meal_items WHERE meal_id = ? ORDER BY position', [id]);
    expect(items.map((i) => [i.position, i.name, i.amount, i.unit])).toEqual([[0, 'Roti, plain', 2, 'roti'], [1, 'Dal tadka', 1, 'katori']]);
    expect((await all('SELECT 1 FROM outbox')).length).toBe(3);
  });

  it('rejects an empty meal, a bad slot and impossible numbers, writing nothing', async () => {
    const base = { date: '2026-12-14', eatenAt: T0, slot: 'dinner' as const, items: [item()] };
    await expect(logMeal(store, { ...base, items: [] })).rejects.toThrow(/at least one/);
    await expect(logMeal(store, { ...base, slot: 'brunch' as never })).rejects.toThrow(/slot/);
    await expect(logMeal(store, { ...base, items: [item({ kcal: -5 })] })).rejects.toThrow(/calories/);
    await expect(logMeal(store, { ...base, items: [item({ amount: 0 })] })).rejects.toThrow(/amount/);
    await expect(logMeal(store, { ...base, items: [item({ grams: Number.NaN })] })).rejects.toThrow(/grams/);
    for (const t of ['meals', 'meal_items', 'outbox']) expect(await all(`SELECT 1 FROM ${t}`), t).toEqual([]);
  });

  it('leaves nothing behind if a write fails part way', async () => {
    const flaky: Db = { ...db, run: (sql, p) => (sql.includes('INSERT INTO meal_items') && String(p).includes('Dal tadka') ? Promise.reject(new Error('disk full')) : db.run(sql, p)) };
    await expect(logMeal(createStore(flaky, { now: () => T0 }), { date: '2026-12-14', eatenAt: T0, slot: 'lunch', items: [item(), item({ name: 'Dal tadka' })] })).rejects.toThrow('disk full');
    for (const t of ['meals', 'meal_items', 'outbox']) expect(await all(`SELECT 1 FROM ${t}`), t).toEqual([]);
  });
});

describe('dayTotals', () => {
  it('adds up the items of that day only', async () => {
    await logMeal(store, { date: '2026-12-14', eatenAt: T0, slot: 'lunch', items: [item()] });
    await logMeal(store, { date: '2026-12-14', eatenAt: T0 + 1, slot: 'dinner', items: [item({ kcal: 100.1, protein: 1.1, carbs: 2.2, fat: 3.3 })] });
    await logMeal(store, { date: '2026-12-15', eatenAt: T0 + 86_400_000, slot: 'lunch', items: [item({ kcal: 999 })] });
    expect(await dayTotals(db, '2026-12-14')).toEqual({ kcal: 337.7, protein: 8.9, carbs: 43.8, fat: 6.3 });
  });

  it('is zero for a day with nothing, and ignores a deleted meal or item', async () => {
    expect(await dayTotals(db, '2026-12-14')).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
    const meal = await logMeal(store, { date: '2026-12-14', eatenAt: T0, slot: 'lunch', items: [item(), item({ kcal: 50 })] });
    const [second] = await all<{ id: string }>('SELECT id FROM meal_items WHERE meal_id = ? AND kcal = 50', [meal]);
    await store.remove('meal_items', second!.id);
    expect((await dayTotals(db, '2026-12-14')).kcal).toBe(237.6);
    await store.remove('meals', meal);
    expect((await dayTotals(db, '2026-12-14')).kcal).toBe(0);
  });
});

describe('loadRecent', () => {
  it('lists foods you ate, most recent first, once each, including custom foods', async () => {
    const custom = await createCustomFood(store, { name: 'Amma dal', kcal100: 110, protein100: 6, carbs100: 15, fat100: 3, portions: [] });
    await logMeal(store, { date: '2026-12-12', eatenAt: T0 - 2 * 86_400_000, slot: 'lunch', items: [item()] });
    await logMeal(store, { date: '2026-12-13', eatenAt: T0 - 86_400_000, slot: 'lunch', items: [item({ foodId: 'food-dal-tadka', name: 'Dal tadka' })] });
    await logMeal(store, { date: '2026-12-14', eatenAt: T0, slot: 'dinner', items: [item({ foodId: custom, name: 'Amma dal' }), item()] });
    expect((await loadRecent(db)).map((f) => f.name)).toEqual(['Roti, plain', 'Amma dal', 'Dal tadka']);
  });

  it('skips items with no food id and foods that no longer exist, and respects the limit', async () => {
    await logMeal(store, { date: '2026-12-14', eatenAt: T0, slot: 'dinner', items: [item({ foodId: null, name: 'Mystery' }), item({ foodId: 'gone', name: 'Gone' }), item()] });
    expect((await loadRecent(db)).map((f) => f.name)).toEqual(['Roti, plain']);
    expect(await loadRecent(db, 0)).toEqual([]);
  });
});

describe('loadTargets', () => {
  it('is null before onboarding, and the profile targets after', async () => {
    expect(await loadTargets(db)).toEqual({ kcal: null, protein: null, steps: 5000 });
    await store.insert('profile', { kcal_target: 2290, protein_g_target: 160, onboarded_at: T0 });
    expect(await loadTargets(db)).toEqual({ kcal: 2290, protein: 160, steps: 5000 });
    await db.run('UPDATE profile SET steps_target = 8000');
    expect((await loadTargets(db)).steps).toBe(8000);
  });
});

describe('loadFood', () => {
  it('finds a catalog food or a custom one by id, and nothing for an unknown or deleted id', async () => {
    expect((await loadFood(db, 'food-dal-tadka'))!.name).toBe('Dal tadka');
    const id = await createCustomFood(store, { name: 'Amma dal', kcal100: 110, protein100: 6, carbs100: 15, fat100: 3, portions: [] });
    expect(await loadFood(db, id)).toMatchObject({ name: 'Amma dal', source: 'custom' });
    await store.remove('custom_foods', id);
    expect(await loadFood(db, id)).toBeUndefined();
    expect(await loadFood(db, 'nope')).toBeUndefined();
  });
});

describe('barcodes on your own foods', () => {
  const input = { name: 'Digestive biscuits', kcal100: 471, protein100: 6.8, carbs100: 62, fat100: 20, portions: [{ unit: 'serving', grams: 15 }] };

  it('remembers the barcode a food was made for, and finds it again with no signal', async () => {
    const id = await createCustomFood(store, { ...input, barcode: '5000168001001' });
    expect((await findFoodByBarcode(db, '5000168001001'))?.id).toBe(id);
    expect(await findFoodByBarcode(db, '5000168001002')).toBeUndefined();
  });

  it('a food without a barcode is never found by one', async () => {
    await createCustomFood(store, input);
    expect(await findFoodByBarcode(db, '5000168001001')).toBeUndefined();
  });

  it('a deleted food is not found', async () => {
    const id = await createCustomFood(store, { ...input, barcode: '5000168001001' });
    await store.remove('custom_foods', id);
    expect(await findFoodByBarcode(db, '5000168001001')).toBeUndefined();
  });

  it('refuses something that is not a barcode', async () => {
    for (const bad of ['abc', '123', '1234567890123456', '5000 168']) await expect(createCustomFood(store, { ...input, barcode: bad })).rejects.toThrow(/barcode/i);
  });

  it('the newest food wins when two were made for the same barcode', async () => {
    const a = await createCustomFood(store, { ...input, barcode: '5000168001001' });
    const later = createStore(db, { now: () => T0 + 5000 });
    const b = await createCustomFood(later, { ...input, name: 'Digestive biscuits v2', barcode: '5000168001001' });
    expect((await findFoodByBarcode(db, '5000168001001'))?.id).toBe(b);
    expect(a).not.toBe(b);
  });
});
