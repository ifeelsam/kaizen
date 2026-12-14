/** Health Connect exercise type codes (checked against androidx.health.connect:connect-client 1.1.0) to short names. */
const LABELS: Record<number, string> = {
  0: 'Workout',
  8: 'Ride',
  16: 'Dance',
  25: 'Elliptical',
  37: 'Hike',
  48: 'Pilates',
  54: 'Rowing',
  56: 'Run',
  70: 'Strength',
  74: 'Swim',
  79: 'Walk',
  83: 'Yoga',
};

/** The name to show for a workout read from Health Connect: its own title if it has one, else the type, else "Workout". */
export function exerciseLabel(kind: string, title: string | null): string {
  if (title && title.trim()) return title.trim();
  return LABELS[Number(kind)] ?? 'Workout';
}
