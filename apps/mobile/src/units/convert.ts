// Everything is stored in kilograms. Pounds exist only on the way in and out of the screens.
export type Units = 'metric' | 'imperial';

const LB_PER_KG = 2.20462262185;

export const kgToLb = (kg: number) => kg * LB_PER_KG;
/** To three decimals (1 g), enough that the pounds typed come back exactly. */
export const lbToKg = (lb: number) => Number((lb / LB_PER_KG).toFixed(3));

/** The number to store (kg) for a weight typed in the user's unit. */
export const toKg = (value: number, units: Units) => (units === 'imperial' ? lbToKg(value) : value);

/** A weight for display, no unit: kg to two decimals or pounds to one, with trailing zeros trimmed. */
export function fmtWeight(kg: number, units: Units): string {
  return units === 'imperial' ? String(Number(kgToLb(kg).toFixed(1))) : String(Number(kg.toFixed(2)));
}

export const weightLabel = (units: Units) => (units === 'imperial' ? 'lb' : 'kg');

/** One tap of + on a weight: 2.5 kg, or 5 lb. Returned in kg. */
export const weightStep = (units: Units) => (units === 'imperial' ? lbToKg(5) : 2.5);

/** A weight or a change in weight to a fixed number of decimals, in the user's unit (for trend weights and rates). */
export const fmtWeightFixed = (kg: number, units: Units, decimals: number) => (units === 'imperial' ? kgToLb(kg) : kg).toFixed(decimals);

/** Workout volume, rounded, with thousands separators, in the user's unit. */
export const fmtVolume = (kg: number, units: Units) => Math.round(units === 'imperial' ? kgToLb(kg) : kg).toLocaleString('en-US');
