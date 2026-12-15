import { describe, expect, it } from 'vitest';
import { derivedDay, doneDates, monthMarks, personalBests, streakOf, weeklyDone } from './derive';
import { MS, plan, rec, session, set } from './fixtures';
import { buildModel } from './model';

const TODAY = '2026-12-16'; // a Wednesday

/** Done: Mon 30 Nov to Fri 4 Dec in full, and this week's Monday and Tuesday. */
function months() {
  const dates = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-14', '2026-12-15'];
  return dates.map((d, i) => session(d, ['Legs', 'Upper', 'Lower', 'Push', 'Pull'][i % 5]!, { program_day_id: `day-${i % 5}` }, `s-${d}`));
}

describe('streaks and weekly counts', () => {
  it('counts a met week, skips nothing it should not, and keeps the running week out of the streak until it is met', () => {
    const m = buildModel([...plan(), ...months()]);
    const s = streakOf(m, TODAY);
    // Week of 30 Nov met (5/5). Week of 7 Dec: nothing done, 5 planned: broken. Current week (14 Dec) has 2 of 5 so far.
    expect(s).toEqual({ current: 0, best: 1 });
  });

  it('a swapped day and a rest day are respected', () => {
    const m = buildModel([
      ...plan(),
      ...months().slice(0, 4), // Mon-Thu of week one
      rec('schedule_overrides', { date: '2026-12-04', is_rest: 1, short: 0, program_day_id: null }), // Friday made a rest day
    ]);
    expect(streakOf(m, '2026-12-06').best).toBe(1); // 4 planned, 4 done
  });

  it('a deleted workout no longer counts', () => {
    const all = months();
    const m1 = buildModel([...plan(), ...all]);
    expect(doneDates(m1)).toHaveLength(7);
    const withDelete = all.map((r) => (r.id === 's-2026-12-02' ? { ...r, deleted: true } : r));
    const m2 = buildModel([...plan(), ...withDelete]);
    expect(doneDates(m2)).toHaveLength(6);
    expect(streakOf(m2, '2026-12-06').best).toBe(0); // week one is now 4 of 5
  });

  it('an unfinished (active) session is not a done workout', () => {
    const m = buildModel([...plan(), session('2026-12-15', 'Upper', { status: 'active', ended_at: null }, 'live')]);
    expect(doneDates(m)).toEqual([]);
  });

  it('weeklyDone lists the last weeks oldest first with planned and done', () => {
    const m = buildModel([...plan(), ...months()]);
    const w = weeklyDone(m, TODAY, 3);
    expect(w.map((x) => x.weekStart)).toEqual(['2026-11-30', '2026-12-07', '2026-12-14']);
    expect(w.map((x) => x.done)).toEqual([5, 0, 2]);
    expect(w.map((x) => x.planned)).toEqual([5, 5, 5]);
  });

  it('with no program there is nothing to measure against', () => {
    const m = buildModel([session('2026-12-15', 'Ad hoc')]);
    expect(streakOf(m, TODAY)).toEqual({ current: 0, best: 0 });
    expect(weeklyDone(m, TODAY, 2).map((x) => x.planned)).toEqual([0, 0]);
  });
});

describe('personal bests', () => {
  it('uses done working sets of finished sessions only, and sees an edit made later', () => {
    const s1 = session('2026-12-01', 'Upper', {}, 'a');
    const s2 = session('2026-12-08', 'Upper', {}, 'b');
    const live = session('2026-12-09', 'Upper', { status: 'active' }, 'c');
    const m = buildModel([
      s1, s2, live,
      set('a', 'bench', 60, 8), set('a', 'bench', 40, 12, { is_warmup: 1 }),
      set('b', 'bench', 62.5, 6), set('b', 'bench', 100, 5, { done_at: null }), // planned, never done
      set('b', 'bench', 90, 5, {}, { deleted: true }),
      set('c', 'bench', 200, 1), // the workout is still running
    ]);
    const b = personalBests(m).get('bench')!;
    expect(b.heaviest).toMatchObject({ weightKg: 62.5, reps: 6, date: '2026-12-08' });
  });
});

describe('a day in history', () => {
  const s1 = session('2026-12-01', 'Upper', { started_at: MS('2026-12-01', '09:00'), ended_at: MS('2026-12-01', '09:50') }, 'a');
  const s2 = session('2026-12-08', 'Upper', { started_at: MS('2026-12-08', '09:00'), ended_at: MS('2026-12-08', '10:12') }, 'b');
  const records = [
    s1, s2,
    set('a', 'bench', 60, 8, { position: 0, set_index: 0 }),
    set('b', 'bench', 62.5, 8, { position: 0, set_index: 0 }),
    set('b', 'bench', 62.5, 7, { position: 0, set_index: 1 }),
    set('b', 'row', 50, 10, { position: 1, set_index: 0 }),
    set('b', 'row', 50, 10, { position: 1, set_index: 1, done_at: null }), // skipped
    set('b', 'row', 20, 10, { position: 1, set_index: 2, is_warmup: 1 }),
    rec('meals', { date: '2026-12-08', eaten_at: MS('2026-12-08', '13:00'), slot: 'lunch' }, { id: 'm1' }),
    rec('meal_items', { meal_id: 'm1', position: 0, name: 'Roti', amount: 2, unit: 'piece', grams: 80, kcal: 240, protein_g: 8, carbs_g: 46, fat_g: 3 }),
    rec('meal_items', { meal_id: 'm1', position: 1, name: 'Dal', amount: 1, unit: 'katori', grams: 150, kcal: 170, protein_g: 9, carbs_g: 25, fat_g: 4 }),
    rec('weigh_ins', { measured_at: MS('2026-12-08', '07:00'), weight_kg: 73.1, source: 'manual' }),
  ];

  it('lists exercises in the order they were done, with done sets, volume and duration', () => {
    const d = derivedDay(buildModel(records), '2026-12-08');
    expect(d.sessions).toHaveLength(1);
    const x = d.sessions[0]!;
    expect(x.name).toBe('Upper');
    expect(x.durationMin).toBe(72);
    expect(x.exercises.map((e) => e.exerciseId)).toEqual(['bench', 'row']);
    expect(x.exercises[0]!.sets.map((s) => [s.weightKg, s.reps])).toEqual([[62.5, 8], [62.5, 7]]);
    expect(x.exercises[1]!.sets).toHaveLength(2); // the working set and the warm-up; the skipped one is not a set
    expect(x.setsDone).toBe(4);
    expect(x.volumeKg).toBe(62.5 * 8 + 62.5 * 7 + 50 * 10); // warm-ups are not volume
  });

  it('finds the records that session set against what came before', () => {
    const x = derivedDay(buildModel(records), '2026-12-08').sessions[0]!;
    expect(x.records.map((r) => [r.exerciseId, r.kind])).toEqual([['bench', 'heaviest']]);
    expect(x.records[0]!.change).toBe(2.5);
    // The first-ever session has nothing to beat.
    expect(derivedDay(buildModel(records), '2026-12-01').sessions[0]!.records).toEqual([]);
  });

  it('ignores later workouts when working out what an earlier day beat', () => {
    const later = [session('2026-12-15', 'Upper', { started_at: MS('2026-12-15', '09:00') }, 'later'), set('later', 'bench', 80, 5)];
    const x = derivedDay(buildModel([...records, ...later]), '2026-12-08').sessions[0]!;
    expect(x.records.map((r) => [r.exerciseId, r.kind])).toEqual([['bench', 'heaviest']]);
    expect(derivedDay(buildModel([...records, ...later]), '2026-12-15').sessions[0]!.records[0]).toMatchObject({ exerciseId: 'bench', change: 17.5 });
  });

  it('totals the meals and shows the weigh-in', () => {
    const d = derivedDay(buildModel(records), '2026-12-08');
    expect(d.meals.kcal).toBe(410);
    expect(d.meals.protein).toBe(17);
    expect(d.meals.count).toBe(1);
    expect(d.weighIn?.weightKg).toBe(73.1);
  });

  it('a day with nothing is empty', () => {
    const d = derivedDay(buildModel(records), '2026-12-09');
    expect(d.sessions).toEqual([]);
    expect(d.meals).toMatchObject({ count: 0, kcal: 0 });
    expect(d.weighIn).toBeNull();
  });

  it('marks the days of a month that have a workout or a meal', () => {
    const marks = monthMarks(buildModel(records), '2026-12-01');
    expect(marks.get('2026-12-01')).toEqual({ workout: true, meals: false });
    expect(marks.get('2026-12-08')).toEqual({ workout: true, meals: true });
    expect(marks.get('2026-12-02')).toBeUndefined();
  });
});
