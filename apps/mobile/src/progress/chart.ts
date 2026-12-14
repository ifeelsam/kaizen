import { addDays } from '@fitness/stats';

export interface ChartPoint {
  date: string;
  weightKg: number;
  trendKg: number;
}
export interface ChartInput {
  points: ChartPoint[];
  /** The target pace line. */
  target: { fromDate: string; fromKg: number; toDate: string; toKg: number } | null;
  width: number;
  height: number;
  padX: number;
  padTop: number;
  padBottom: number;
}

const dayNumber = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / 86_400_000);

/** Screen coordinates for the weight chart. x follows the calendar, y puts heavier weights higher. */
export function chartGeometry({ points, target, width, height, padX, padTop, padBottom }: ChartInput) {
  if (points.length === 0) return null;
  const dates = [...points.map((p) => p.date), ...(target ? [target.fromDate, target.toDate] : [])].map(dayNumber);
  const d0 = Math.min(...dates), d1 = Math.max(...dates);
  const kgs = [...points.flatMap((p) => [p.weightKg, p.trendKg]), ...(target ? [target.fromKg, target.toKg] : [])];
  let lo = Math.min(...kgs) - 0.25, hi = Math.max(...kgs) + 0.25;
  if (hi - lo < 1) {
    const mid = (hi + lo) / 2;
    lo = mid - 0.5;
    hi = mid + 0.5;
  }
  const plotH = height - padTop - padBottom;
  const x = (date: string) => (d1 === d0 ? padX : padX + ((dayNumber(date) - d0) / (d1 - d0)) * (width - 2 * padX));
  const y = (kg: number) => padTop + ((hi - kg) / (hi - lo)) * plotH;

  const firstDate = points[0]!.date;
  const lastDate = points[points.length - 1]!.date;
  return {
    trend: points.map((p) => ({ x: x(p.date), y: y(p.trendKg) })),
    dots: points.map((p) => ({ x: x(p.date), y: y(p.weightKg) })),
    target: target ? { x1: x(target.fromDate), y1: y(target.fromKg), x2: x(target.toDate), y2: y(target.toKg) } : null,
    ticks: [0, 1, 2].map((i) => ({ kg: hi - ((hi - lo) * i) / 2, y: y(hi - ((hi - lo) * i) / 2) })),
    firstDate,
    lastDate,
    midDate: addDays(firstDate, Math.round((dayNumber(lastDate) - dayNumber(firstDate)) / 2)),
  };
}
