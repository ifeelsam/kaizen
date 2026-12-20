// Body measurements by date. Only the logs are stored; the trend is worked out here.

export const MEASUREMENT_KINDS = ['waist', 'hips', 'chest', 'arm', 'thigh'] as const;
export type MeasurementKind = (typeof MEASUREMENT_KINDS)[number];

export interface Measurement {
  /** The local day it was taken. */
  date: string;
  /** When, in ms: decides which of two on one day counts. */
  at: number;
  kind: MeasurementKind;
  cm: number;
}

export interface MeasurementTrend {
  kind: MeasurementKind;
  latest: number;
  /** The day of the latest value. */
  date: string;
  /** Latest minus the first one, or null when there is only one day. */
  change: number | null;
  /** One point a day, oldest first. */
  series: { date: string; cm: number }[];
}

export function measurementTrends(rows: readonly Measurement[]): MeasurementTrend[] {
  const sorted = [...rows].sort((a, b) => a.at - b.at);
  return MEASUREMENT_KINDS.flatMap((kind) => {
    const byDay = new Map<string, number>();
    for (const r of sorted) if (r.kind === kind) byDay.set(r.date, r.cm); // later overwrites earlier
    const series = [...byDay].map(([date, cm]) => ({ date, cm })).sort((a, b) => a.date.localeCompare(b.date));
    const last = series[series.length - 1];
    if (!last) return [];
    const change = series.length > 1 ? Math.round((last.cm - series[0]!.cm) * 10) / 10 : null;
    return [{ kind, latest: last.cm, date: last.date, change, series }];
  });
}
