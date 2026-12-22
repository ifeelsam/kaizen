import type { SyncRecord } from '@fitness/api';
import type { ProgramDraft } from '@fitness/stats';
import { describe, expect, it } from 'vitest';
import { rec } from './fixtures';
import { draftOf, programList, removeRecords, saveRecords } from './programs';

const NOW = Date.UTC(2026, 11, 22, 10);
const TODAY = '2026-12-22';
const ex = (exerciseId: string) => ({ exerciseId, name: exerciseId, primary: [], secondary: [], sets: 3, repMin: 8, repMax: 12, stepKg: 2.5 });
const mine = (): ProgramDraft => ({ templateId: null, name: ' Mine ', days: [{ name: 'B', weekday: 4, exercises: [ex('Row')] }, { name: 'A', weekday: 0, exercises: [ex('Squat'), ex('Bench')] }] });
/** What the server would hold after a push. */
const merge = (have: SyncRecord[], pushed: SyncRecord[]) => [...have.filter((r) => !pushed.some((p) => p.id === r.id)), ...pushed];

const base = [
  rec('programs', { name: 'Old', started_on: '2026-11-30', active: 1, template_id: 'ppl-3' }, { id: 'p-1' }),
  rec('program_days', { program_id: 'p-1', position: 0, name: 'Push', weekday: 0 }, { id: 'd-1' }),
  rec('program_day_exercises', { program_day_id: 'd-1', position: 0, exercise_id: 'Bench', target_sets: 3, rep_min: 6, rep_max: 10, step_kg: 2.5, rest_s: 120 }, { id: 'e-1', updated_at: NOW + 5_000 }),
  rec('schedule_overrides', { date: '2026-12-21', is_rest: 1 }, { id: 'o-past' }),
  rec('schedule_overrides', { date: '2026-12-23', is_rest: 1 }, { id: 'o-next' }),
];

describe('saveRecords', () => {
  it('makes a new program that is not in use, with every column the phone needs, and reads back the same', () => {
    const out = saveRecords(base, mine(), NOW, TODAY);
    expect(out).toHaveLength(6);
    expect(out[0]).toMatchObject({ table: 'programs', deleted: false, data: { name: 'Mine', active: 0, template_id: null, started_on: TODAY } });
    expect(out.every((r) => /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(r.id))).toBe(true);
    const all = merge(base, out);
    expect(programList(all).map((p) => [p.name, p.current])).toEqual([['Old', true], ['Mine', false]]);
    const back = draftOf(all, out[0]!.id, []);
    expect(back.days.map((d) => [d.name, d.weekday, d.exercises.map((e) => e.exerciseId)])).toEqual([['A', 0, ['Squat', 'Bench']], ['B', 4, ['Row']]]);
    expect(saveRecords(all, back, NOW, TODAY)).toEqual([]);
  });

  it('edits only what changed, keeps the other columns, and outranks a phone whose clock is ahead', () => {
    const d = draftOf(base, 'p-1', []);
    d.days[0]!.exercises[0]!.sets = 5;
    const out = saveRecords(base, d, NOW, TODAY);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: 'e-1', updated_at: NOW + 5_001, data: { target_sets: 5, rest_s: 120, exercise_id: 'Bench' } });
  });

  it('clears coming moved days when the current week changes, and leaves past ones', () => {
    const d = draftOf(base, 'p-1', []);
    d.days[0]!.weekday = 2;
    expect(saveRecords(base, d, NOW, TODAY).map((r) => [r.id, r.deleted])).toEqual([['d-1', false], ['o-next', true]]);
  });

  it('deletes a removed day with its exercises', () => {
    const d = draftOf(base, 'p-1', []);
    d.days = [{ name: 'New', weekday: 3, exercises: [ex('Row')] }];
    expect(saveRecords(base, d, NOW, TODAY).filter((r) => r.deleted).map((r) => r.id)).toEqual(['e-1', 'd-1', 'o-next']);
  });

  it('refuses a program with a problem', () => {
    expect(() => saveRecords(base, { ...mine(), name: '' }, NOW, TODAY)).toThrow(/name/);
  });
});

describe('removeRecords', () => {
  it('refuses the current program, removes another', () => {
    expect(() => removeRecords(base, 'p-1', NOW)).toThrow(/current/);
    const all = merge(base, saveRecords(base, mine(), NOW, TODAY));
    const id = programList(all)[1]!.id;
    expect(programList(merge(all, removeRecords(all, id, NOW + 1)))).toHaveLength(1);
  });
});
