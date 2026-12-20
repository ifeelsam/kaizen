import { localDate, type Measurement, type MeasurementKind } from '@fitness/stats';
import type { Db } from '../db/types';

export const KIND_LABEL: Record<MeasurementKind, string> = { waist: 'Waist', hips: 'Hips', chest: 'Chest', arm: 'Arm', thigh: 'Thigh' };

/** Every live measurement, newest first, ready for measurementTrends. */
export async function loadMeasurements(db: Db): Promise<(Measurement & { id: string })[]> {
  const rows = await db.all<{ id: string; measured_at: number; kind: MeasurementKind; value_cm: number }>('SELECT id, measured_at, kind, value_cm FROM measurements WHERE deleted = 0 ORDER BY measured_at DESC');
  return rows.map((r) => ({ id: r.id, at: r.measured_at, date: localDate(new Date(r.measured_at)), kind: r.kind, cm: r.value_cm }));
}
