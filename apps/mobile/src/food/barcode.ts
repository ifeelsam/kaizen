import type { Store } from '../db/store';
import type { Db } from '../db/types';
import { createCustomFood, findFoodByBarcode, type CustomFoodInput } from './db';

/** A packaged food as the server returns it, per 100 g. */
export interface ScannedProduct {
  code: string;
  name: string;
  brand?: string;
  kcal100: number;
  protein100: number;
  carbs100: number;
  fat100: number;
  servingGrams?: number;
}

const NAME_MAX = 80;
const KCAL_MAX = 900;
const clean = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
const floor1 = (n: number) => Math.floor(n * 10) / 10;

/**
 * A scanned product as one of your own foods. Package data is sometimes wrong (calories above 900 per 100 g, macros adding
 * up to more than 100 g), so the numbers are squeezed into what a food can be rather than refusing the scan.
 */
export function productToFood(p: ScannedProduct): CustomFoodInput {
  const brand = p.brand?.trim();
  let name = brand ? `${p.name.trim()} (${brand})` : p.name.trim();
  if (name.length > NAME_MAX) name = `${name.slice(0, NAME_MAX - 1)}…`;

  let [protein, carbs, fat] = [clean(p.protein100), clean(p.carbs100), clean(p.fat100)];
  const sum = protein + carbs + fat;
  if (sum > 100) [protein, carbs, fat] = [protein, carbs, fat].map((v) => floor1((v * 100) / sum)) as [number, number, number];

  const serving = p.servingGrams;
  const hasServing = serving !== undefined && Number.isFinite(serving) && serving > 0 && serving <= 5000;
  return {
    name,
    kcal100: Math.min(clean(p.kcal100), KCAL_MAX),
    protein100: protein,
    carbs100: carbs,
    fat100: fat,
    portions: hasServing ? [{ unit: 'serving', grams: serving }] : [],
  };
}

/** Saves a scanned product as a custom food (remembering its barcode) and returns its id. Scanning it again finds the same food. */
export async function saveScannedProduct(db: Db, store: Store, p: ScannedProduct): Promise<string> {
  const f = { ...productToFood(p), barcode: p.code };
  const known = await findFoodByBarcode(db, p.code);
  if (known) return known.id;
  const [same] = await db.all<{ id: string }>(
    'SELECT id FROM custom_foods WHERE deleted = 0 AND name = ? AND kcal_100g = ? AND protein_100g = ? AND carbs_100g = ? AND fat_100g = ? LIMIT 1',
    [f.name, f.kcal100, f.protein100, f.carbs100, f.fat100],
  );
  return same ? same.id : createCustomFood(store, f);
}
