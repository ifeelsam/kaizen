import type { CustomFoodInput } from './db';

/** What the label shows: numbers for 100 g, or for one serving of a stated weight. */
export interface LabelEntry {
  name: string;
  basis: 'per100' | 'perServing';
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  /** The serving size on the pack in grams. Required for a per-serving label; optional (to offer "1 serving") for a per-100 g one. */
  servingGrams: number | null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const ok = (n: number, max: number) => Number.isFinite(n) && n >= 0 && n <= max;

/**
 * Typed-in label numbers as a food of your own (per 100 g, as every food is stored). A per-serving label is scaled up to
 * 100 g, and its serving is kept as a portion so it can be logged as "1 serving". Throws a message the form can show.
 */
export function labelToFood(l: LabelEntry): CustomFoodInput {
  const name = l.name.trim();
  if (!name) throw new Error('give the food a name');
  if (!ok(l.kcal, 20_000)) throw new Error('calories must be a number, 0 or more');
  if (!ok(l.protein, 10_000) || !ok(l.carbs, 10_000) || !ok(l.fat, 10_000)) throw new Error('protein, carbs and fat must be numbers, 0 or more');
  const hasServing = l.servingGrams !== null && Number.isFinite(l.servingGrams);
  if (l.basis === 'perServing' && !(hasServing && l.servingGrams! > 0 && l.servingGrams! <= 5000)) throw new Error('a per-serving label needs the serving size in grams (up to 5000)');
  if (hasServing && !(l.servingGrams! > 0 && l.servingGrams! <= 5000)) throw new Error('the serving size must be above 0 g and up to 5000 g');

  const k = l.basis === 'perServing' ? 100 / l.servingGrams! : 1;
  const food = { kcal100: round1(l.kcal * k), protein100: round1(l.protein * k), carbs100: round1(l.carbs * k), fat100: round1(l.fat * k) };
  if (food.protein100 + food.carbs100 + food.fat100 > 100.05) throw new Error('protein, carbs and fat add up to more than 100 g in 100 g: check the numbers and whether the label is per serving');
  return { name, ...food, portions: hasServing ? [{ unit: 'serving', grams: l.servingGrams! }] : [] };
}
