import { useAppState } from '../state';
import { fmtVolume, fmtWeight, fmtWeightFixed, weightLabel, weightStep } from './convert';

/** The user's weight unit and formatters bound to it. Weights are kg everywhere in storage; this is for display only. */
export function useUnits() {
  const { units } = useAppState();
  return {
    units,
    /** 35 -> "35" (kg) or "77.2" (lb), no unit. */
    w: (kg: number) => fmtWeight(kg, units),
    fixed: (kg: number, decimals: number) => fmtWeightFixed(kg, units, decimals),
    vol: (kg: number) => fmtVolume(kg, units),
    label: weightLabel(units),
    /** One tap of + on a weight, in kg. */
    step: weightStep(units),
  };
}
