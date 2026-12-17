import { describe, expect, it } from 'vitest';
import { buildRecipe, type RecipeIngredient } from './recipe';
import type { FoodRef } from './db';

const food = (id: string, name: string, kcal100: number, protein100: number, carbs100: number, fat100: number): FoodRef => ({
  id, name, category: 'x', kcal100, protein100, carbs100, fat100, portions: [], source: 'catalog', favourite: false,
});
const rice = food('rice', 'Rice, raw', 360, 7, 79, 0.6);
const dal = food('dal', 'Toor dal, raw', 335, 22, 57, 1.5);
const oil = food('oil', 'Oil', 900, 0, 0, 100);
const ing = (f: FoodRef, grams: number): RecipeIngredient => ({ food: f, grams });

describe('buildRecipe', () => {
  it('adds up the ingredients and gives the numbers per 100 g of what is cooked', () => {
    const r = buildRecipe({ name: 'Khichdi', ingredients: [ing(rice, 100), ing(dal, 50), ing(oil, 10)], cookedGrams: 500, servings: 2 });
    // totals: kcal 360 + 167.5 + 90 = 617.5; protein 7 + 11 = 18; carbs 79 + 28.5 = 107.5; fat 0.6 + 0.75 + 10 = 11.35
    expect(r.food.kcal100).toBeCloseTo(123.5, 1);
    expect(r.food.protein100).toBeCloseTo(3.6, 1);
    expect(r.food.carbs100).toBeCloseTo(21.5, 1);
    expect(r.food.fat100).toBeCloseTo(2.3, 1);
    expect(r.food.name).toBe('Khichdi');
  });

  it('one serving is the cooked weight divided by the number of servings, offered as a portion', () => {
    const r = buildRecipe({ name: 'Khichdi', ingredients: [ing(rice, 100), ing(dal, 50)], cookedGrams: 500, servings: 4 });
    expect(r.food.portions).toEqual([{ unit: 'serving', grams: 125 }]);
  });

  it('with no cooked weight given, the cooked weight is the weight of the ingredients', () => {
    const r = buildRecipe({ name: 'Mix', ingredients: [ing(rice, 100), ing(dal, 100)], cookedGrams: null, servings: 1 });
    expect(r.cookedGrams).toBe(200);
    expect(r.food.kcal100).toBeCloseTo((360 + 335) / 2, 1);
  });

  it('what you log of a serving adds up to the whole pot', () => {
    const r = buildRecipe({ name: 'Khichdi', ingredients: [ing(rice, 100), ing(dal, 50), ing(oil, 10)], cookedGrams: 500, servings: 4 });
    const serving = r.food.portions[0]!.grams;
    const perServing = (r.food.kcal100 * serving) / 100;
    expect(perServing * 4).toBeCloseTo(617.5, 0);
  });

  it('remembers the ingredients so the recipe can be opened and changed later', () => {
    const r = buildRecipe({ name: 'Khichdi', ingredients: [ing(rice, 100), ing(dal, 50)], cookedGrams: 500, servings: 2 });
    expect(JSON.parse(r.recipeJson)).toEqual({ servings: 2, cookedGrams: 500, items: [{ foodId: 'rice', name: 'Rice, raw', grams: 100 }, { foodId: 'dal', name: 'Toor dal, raw', grams: 50 }] });
  });

  it('refuses a recipe with no ingredients, no name, or weights that cannot be right', () => {
    expect(() => buildRecipe({ name: 'x', ingredients: [], cookedGrams: null, servings: 1 })).toThrow(/ingredient/i);
    expect(() => buildRecipe({ name: ' ', ingredients: [ing(rice, 100)], cookedGrams: null, servings: 1 })).toThrow(/name/i);
    expect(() => buildRecipe({ name: 'x', ingredients: [ing(rice, 0)], cookedGrams: null, servings: 1 })).toThrow(/grams/i);
    expect(() => buildRecipe({ name: 'x', ingredients: [ing(rice, -5)], cookedGrams: null, servings: 1 })).toThrow(/grams/i);
    expect(() => buildRecipe({ name: 'x', ingredients: [ing(rice, 100)], cookedGrams: 0, servings: 1 })).toThrow(/cooked weight/i);
    expect(() => buildRecipe({ name: 'x', ingredients: [ing(rice, 100)], cookedGrams: null, servings: 0 })).toThrow(/servings/i);
    expect(() => buildRecipe({ name: 'x', ingredients: [ing(rice, 100)], cookedGrams: null, servings: 1.5 })).toThrow(/servings/i);
  });

  it('a pot that boils down (cooked weight below the raw weight) gets stronger per 100 g', () => {
    const thin = buildRecipe({ name: 'a', ingredients: [ing(rice, 100)], cookedGrams: 300, servings: 1 });
    const thick = buildRecipe({ name: 'a', ingredients: [ing(rice, 100)], cookedGrams: 150, servings: 1 });
    expect(thick.food.kcal100).toBeGreaterThan(thin.food.kcal100);
  });

  it('keeps per-100 g macros within what a food can be', () => {
    const r = buildRecipe({ name: 'Ghee ball', ingredients: [ing(oil, 100)], cookedGrams: 50, servings: 1 }); // 1800 kcal per 100 g would be impossible
    expect(r.food.kcal100).toBeLessThanOrEqual(900);
    expect(r.food.protein100 + r.food.carbs100 + r.food.fat100).toBeLessThanOrEqual(100);
  });
});
