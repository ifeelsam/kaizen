// Calendar days as 'YYYY-MM-DD' strings. UTC arithmetic keeps daylight saving from moving a day.

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** 0 = Monday ... 6 = Sunday. */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/** The device's local calendar day for a moment, not the UTC day. */
export function localDate(at: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())}`;
}

export const monthStartOf = (date: string) => `${date.slice(0, 7)}-01`;

export function addMonths(monthStart: string, n: number): string {
  const [y, m] = monthStart.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 10);
}

/** A month as calendar cells, Monday first: null for the blanks before the 1st, then every date. */
export function monthCells(monthStart: string): (string | null)[] {
  const lead = weekdayOf(monthStart);
  const next = addMonths(monthStart, 1);
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let d = monthStart; d < next; d = addDays(d, 1)) cells.push(d);
  return cells;
}

/** Whole years between a birth date and a day. */
export function ageOn(birthDate: string, day: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number) as [number, number, number];
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}
