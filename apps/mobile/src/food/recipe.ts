import { sumNutrition } from '@fitness/stats';
import type { CustomFoodInput, FoodRef } from './db';
import { scaleFood } from './portions';

export interface RecipeIngredient {
  food: FoodRef;
  grams: number;
}

export interface RecipeInput {
  name: string;
  ingredients: RecipeIngredient[];
  /** What the finished pot weighs. Null means the same as the ingredients (nothing boiled away or soaked up). */
  cookedGrams: number | null;
  servings: number;
}

export interface Recipe {
  /** A food of your own, per 100 g of what is cooked, with "serving" as a portion. */
  food: CustomFoodInput;
  cookedGrams: number;
  /** The ingredients as JSON, to keep with the food so the recipe can be opened again. */
  recipeJson: string;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const floor1 = (n: number) => Math.floor(n * 10) / 10;

/** Works out a recipe: the numbers for every 100 g of the cooked dish, and the weight of one serving. */
export function buildRecipe(r: RecipeInput): Recipe {
  const name = r.name.trim();
  if (!name) throw new Error('give the recipe a name');
  if (r.ingredients.length === 0) throw new Error('add at least one ingredient');
  for (const i of r.ingredients) if (!(Number.isFinite(i.grams) && i.grams > 0 && i.grams <= 100_000)) throw new Error(`${i.food.name}: grams must be above 0`);
  if (!Number.isInteger(r.servings) || r.servings < 1 || r.servings > 100) throw new Error('servings must be a whole number from 1 to 100');
  const rawGrams = r.ingredients.reduce((n, i) => n + i.grams, 0);
  const cookedGrams = r.cookedGrams ?? rawGrams;
  if (!(Number.isFinite(cookedGrams) && cookedGrams > 0 && cookedGrams <= 200_000)) throw new Error('the cooked weight must be above 0 g');

  const total = sumNutrition(r.ingredients.map((i) => scaleFood(i.food, i.grams)));
  const per100 = (n: number) => (n * 100) / cookedGrams;
  let [protein, carbs, fat] = [per100(total.protein), per100(total.carbs), per100(total.fat)];
  const macros = protein + carbs + fat;
  const squeezed = macros > 100;
  if (squeezed) [protein, carbs, fat] = [protein, carbs, fat].map((v) => (v * 100) / macros);
  // Rounded to one decimal; when the numbers had to be squeezed under 100 g they are rounded down so they still fit.
  const tidy = squeezed ? floor1 : round1;

  return {
    cookedGrams,
    recipeJson: JSON.stringify({ servings: r.servings, cookedGrams, items: r.ingredients.map((i) => ({ foodId: i.food.id, name: i.food.name, grams: i.grams })) }),
    food: {
      name,
      kcal100: Math.min(round1(per100(total.kcal)), 900),
      protein100: tidy(protein),
      carbs100: tidy(carbs),
      fat100: tidy(fat),
      portions: [{ unit: 'serving', grams: round1(cookedGrams / r.servings) }],
    },
  };
}
