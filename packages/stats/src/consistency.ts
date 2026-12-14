import { addDays } from './dates';

/** "4 of 7 days": how many of the last 7 days (today included) have at least one meal logged. No penalty wording. */
export function loggingConsistency(mealDates: string[], today: string): { logged: number; of: number; days: { date: string; logged: boolean }[] } {
  const have = new Set(mealDates);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    return { date, logged: have.has(date) };
  });
  return { logged: days.filter((d) => d.logged).length, of: 7, days };
}
