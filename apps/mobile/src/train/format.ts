import { weekdayOf } from '@fitness/stats';

export const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const dowName = (date: string) => DOW[weekdayOf(date)]!;
const dayOfMonth = (date: string) => Number(date.slice(8, 10));

/** "Full body A" -> "Full A", "Push" -> "Push": short enough for a day cell, and A and B stay apart. */
export function shortName(name: string): string {
  const words = name.trim().split(/\s+/);
  const last = words[words.length - 1]!;
  return words.length > 1 && /^[A-Za-z0-9]$/.test(last) ? `${words[0]} ${last}` : words[0]!;
}

export const dayLabel = (date: string, today: string) => (date === today ? 'TODAY' : `${dowName(date).toUpperCase()} ${dayOfMonth(date)}`);
export const dateNumber = dayOfMonth;

interface Held {
  date: string;
  /** Session name, or null for a rest day. */
  name: string | null;
}

/** The toast after swapping two days: `a` and `b` are the days as they were before the swap. */
export function swapMessage(a: Held, b: Held): string {
  if (a.name && b.name) return `${a.name} is now ${dowName(b.date)}, ${b.name} is ${dowName(a.date)}.`;
  const [session, rest] = a.name ? [a, b] : [b, a];
  return `${session.name} moved to ${dowName(rest.date)}. ${dowName(session.date)} is a rest day.`;
}
