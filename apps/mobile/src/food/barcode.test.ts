import { catalogVersion, exercises, foods } from '@fitness/data';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { seedCatalog } from '../db/seed';
import { createStore, type Store } from '../db/store';
import { memoryDb } from '../db/testDb';
import type { Db } from '../db/types';
import { loadFood } from './db';
import { productToFood, saveScannedProduct, type ScannedProduct } from './barcode';

const biscuit: ScannedProduct = { code: '5000168001001', name: 'Digestive biscuits', brand: "McVitie's", kcal100: 471.4, protein100: 6.8, carbs100: 62, fat100: 20, servingGrams: 15 };

describe('productToFood', () => {
  it('names it with its brand, keeps the numbers, and offers the package serving first', () => {
    expect(productToFood(biscuit)).toEqual({
      name: "Digestive biscuits (McVitie's)",
      kcal100: 471.4, protein100: 6.8, carbs100: 62, fat100: 20,
      portions: [{ unit: 'serving', grams: 15 }],
    });
  });

  it('without a serving size the amount is in grams (100 g to start)', () => {
    expect(productToFood({ ...biscuit, servingGrams: undefined }).portions).toEqual([]);
  });

  it('leaves out a serving that cannot be right', () => {
    for (const g of [0, -3, 6000, Number.NaN]) expect(productToFood({ ...biscuit, servingGrams: g }).portions).toEqual([]);
  });

  it('without a brand there are no empty brackets', () => {
    expect(productToFood({ ...biscuit, brand: undefined }).name).toBe('Digestive biscuits');
    expect(productToFood({ ...biscuit, brand: '  ' }).name).toBe('Digestive biscuits');
  });

  it('keeps a long name within 80 characters', () => {
    const f = productToFood({ ...biscuit, name: 'X'.repeat(100) });
    expect(f.name.length).toBeLessThanOrEqual(80);
  });

  it('squeezes numbers that package data got wrong into what a food can be', () => {
    const f = productToFood({ ...biscuit, kcal100: 950, protein100: 40, carbs100: 40, fat100: 40 });
    expect(f.kcal100).toBe(900);
    expect(f.protein100 + f.carbs100 + f.fat100).toBeLessThanOrEqual(100);
    expect(f.protein100).toBeCloseTo(f.carbs100, 5); // shrunk together, in proportion
    const slightly = productToFood({ ...biscuit, protein100: 18.5, carbs100: 62, fat100: 20 }); // 100.5 g in 100 g
    expect(slightly.protein100 + slightly.carbs100 + slightly.fat100).toBeLessThanOrEqual(100);
    const clean = productToFood({ ...biscuit, protein100: -2 });
    expect(clean.protein100).toBe(0);
  });
});

describe('saveScannedProduct', () => {
  let db: Db;
  let store: Store;
  beforeEach(async () => {
    db = memoryDb();
    await migrate(db);
    await seedCatalog(db, { version: catalogVersion, exercises, foods });
    store = createStore(db, { now: () => 1_800_000_000_000 });
  });

  it('saves it as one of your own foods that can be logged straight away', async () => {
    const id = await saveScannedProduct(db, store, biscuit);
    const f = (await loadFood(db, id))!;
    expect(f).toMatchObject({ name: "Digestive biscuits (McVitie's)", kcal100: 471.4, portions: [{ unit: 'serving', grams: 15 }] });
  });

  it('scanning the same product again reuses the food instead of adding another', async () => {
    const a = await saveScannedProduct(db, store, biscuit);
    const b = await saveScannedProduct(db, store, biscuit);
    expect(b).toBe(a);
    expect((await db.all('SELECT 1 FROM custom_foods WHERE deleted = 0')).length).toBe(1);
  });

  it('a different product with the same name is its own food', async () => {
    const a = await saveScannedProduct(db, store, biscuit);
    const b = await saveScannedProduct(db, store, { ...biscuit, code: '5000168001002', kcal100: 300 });
    expect(b).not.toBe(a);
  });

  it('a food you deleted is made again, not resurrected', async () => {
    const a = await saveScannedProduct(db, store, biscuit);
    await store.remove('custom_foods', a);
    const b = await saveScannedProduct(db, store, biscuit);
    expect(b).not.toBe(a);
    expect((await loadFood(db, b))!.name).toContain('Digestive');
  });
});
