import { describe, expect, it } from 'vitest';
import { MS, plan, rec, session, set } from './fixtures';
import { buildModel } from './model';

describe('buildModel', () => {
  it('maps the active program, its days in order, and live overrides', () => {
    const m = buildModel([
      ...plan(),
      rec('schedule_overrides', { date: '2026-12-16', is_rest: 1, short: 0, program_day_id: null }, { id: 'o1' }),
      rec('schedule_overrides', { date: '2026-12-17', is_rest: 0, short: 1, program_day_id: 'day-1' }, { id: 'o2', deleted: true }),
    ]);
    expect(m.program?.startedOn).toBe('2026-11-30');
    expect(m.program?.days.map((d) => d.name)).toEqual(['Legs', 'Upper', 'Lower', 'Push', 'Pull']);
    expect(m.program?.days[0]).toMatchObject({ id: 'day-0', weekday: 0 });
    expect(m.overrides).toEqual([{ id: 'o1', date: '2026-12-16', dayId: null, isRest: true, short: false }]);
  });

  it('ignores deleted rows and rows whose parent is gone', () => {
    const s1 = session('2026-12-01', 'Legs', {}, 's1');
    const s2 = session('2026-12-02', 'Upper', {}, 's2');
    const gone = { ...session('2026-12-03', 'Lower', {}, 's3'), deleted: true };
    const m = buildModel([
      s1, s2, gone,
      set('s1', 'squat', 100, 5), set('s1', 'squat', 100, 5, {}, { deleted: true }),
      set('s3', 'bench', 60, 8), // its session was deleted
      set('nope', 'bench', 60, 8), // never existed
      rec('meals', { date: '2026-12-01', eaten_at: MS('2026-12-01'), slot: 'lunch' }, { id: 'm1' }),
      rec('meal_items', { meal_id: 'm1', position: 0, name: 'Roti', amount: 2, unit: 'piece', grams: 80, kcal: 240, protein_g: 8, carbs_g: 46, fat_g: 3 }),
      rec('meal_items', { meal_id: 'm1', position: 1, name: 'Dal', amount: 1, unit: 'katori', grams: 150, kcal: 170, protein_g: 9, carbs_g: 25, fat_g: 4 }, { deleted: true }),
      rec('meal_items', { meal_id: 'gone', position: 0, name: 'Ghost', amount: 1, unit: 'x', grams: 1, kcal: 1, protein_g: 0, carbs_g: 0, fat_g: 0 }),
    ]);
    expect(m.sessions.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(m.sets).toHaveLength(1);
    expect(m.meals).toHaveLength(1);
    expect(m.meals[0]!.items.map((i) => i.name)).toEqual(['Roti']);
  });

  it('picks the newest program when two are active (two phones onboarded)', () => {
    const old = rec('programs', { name: 'Old', started_on: '2026-10-05', active: 1 }, { id: 'p-old', updated_at: 10 });
    const fresh = rec('programs', { name: 'New', started_on: '2026-11-30', active: 1 }, { id: 'p-new', updated_at: 20 });
    const inactive = rec('programs', { name: 'Archived', started_on: '2026-12-01', active: 0 }, { id: 'p-x', updated_at: 30 });
    const m = buildModel([old, fresh, inactive, rec('program_days', { program_id: 'p-old', position: 0, name: 'OldDay', weekday: 0 }), rec('program_days', { program_id: 'p-new', position: 0, name: 'NewDay', weekday: 0 })]);
    expect(m.program?.name).toBe('New');
    expect(m.program?.days.map((d) => d.name)).toEqual(['NewDay']);
  });

  it('is empty, not broken, with no data', () => {
    const m = buildModel([]);
    expect(m).toMatchObject({ units: 'metric', program: null, sessions: [], sets: [], meals: [], weighIns: [], overrides: [] });
  });

  it('shows weights in pounds when the profile says so', () => {
    expect(buildModel([rec('profile', { units: 'imperial' })]).units).toBe('imperial');
    expect(buildModel([rec('profile', { units: 'metric' })]).units).toBe('metric');
  });

  it('turns weigh-in times into dates and keeps kg', () => {
    const m = buildModel([rec('weigh_ins', { measured_at: MS('2026-12-15', '07:30'), weight_kg: 73.4, source: 'manual' })]);
    expect(m.weighIns[0]).toMatchObject({ weightKg: 73.4 });
    expect(m.weighIns[0]!.measuredAt).toBe(MS('2026-12-15', '07:30'));
  });
});
