const LB_PER_KG = 2.2046226218;

export type Units = 'metric' | 'imperial';

/** "62.5 kg" or "137.8 lb". Stored weights are kg; this is only for showing. */
export function weight(kg: number, units: Units): string {
  const v = units === 'imperial' ? kg * LB_PER_KG : kg;
  return `${Number(v.toFixed(1)).toLocaleString('en-US')} ${units === 'imperial' ? 'lb' : 'kg'}`;
}

export const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const longDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
export const monthName = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export function ago(at: number, now: number): string {
  if (!at) return 'never';
  const min = Math.floor((now - at) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`;
}
