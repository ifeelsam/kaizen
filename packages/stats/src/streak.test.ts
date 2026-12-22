import { describe, expect, it } from 'vitest';
import type { OverrideRow, PlanDay } from './schedule';
import { plansByWeek, workoutStreak } from './streak';

// Program starts Mon 30 Nov 2026. Sessions A, B, C on Mon, Wed, Fri.
// Weeks: W1 = 30 Nov, W2 = 7 Dec, W3 = 14 Dec, W4 = 21 Dec, W5 = 28 Dec.
const days: PlanDay[] = [{ id: 'A', weekday: 0 }, { id: 'B', weekday: 2 }, { id: 'C', weekday: 4 }];
const START = '2026-11-30';
const W1 = ['2026-11-30', '2026-12-02', '2026-12-04'];
const W2 = ['2026-12-07', '2026-12-09', '2026-12-11'];
const W3 = ['2026-12-14', '2026-12-16', '2026-12-18'];
const W4 = ['2026-12-21', '2026-12-23', '2026-12-25'];
const ov = (date: string, dayId: string | null, short = false): OverrideRow => ({ id: `o-${date}`, date, dayId, isRest: dayId === null, short });

const run = (done: string[], today: string, overrides: OverrideRow[] = [], start = START) => workoutStreak({ today, programStart: start, days, overrides, doneDates: done });

describe('workoutStreak', () => {
  it('is zero before anything has been done, and the first week is still open', () => {
    expect(run([], '2026-11-30')).toEqual({ current: 0, best: 0 });
  });

  it('counts every completed week where all planned sessions were done', () => {
    expect(run([...W1, ...W2], '2026-12-14')).toEqual({ current: 2, best: 2 });
  });

  it('does not break a streak because this week is not finished yet', () => {
    expect(run([...W1, ...W2, W3[0]!], '2026-12-16')).toEqual({ current: 2, best: 2 });
  });

  it('adds this week once all its planned sessions are done', () => {
    expect(run([...W1, ...W2, ...W3], '2026-12-18')).toEqual({ current: 3, best: 3 });
  });

  it('a completed week with a session missing breaks the streak, and the best is kept', () => {
    // W1, W2, W3 met; W4 missed one; W5 in progress and met so far
    const w4Short = W4.slice(0, 2);
    const w5 = ['2026-12-28', '2026-12-30', '2027-01-01'];
    expect(run([...W1, ...W2, ...W3, ...w4Short, ...w5], '2027-01-01')).toEqual({ current: 1, best: 3 });
  });

  it('recovers after a missed week: the streak starts again at one', () => {
    expect(run([...W1, ...W3], '2026-12-21')).toEqual({ current: 1, best: 1 });
  });

  it('a swapped day does not break it: Wednesday\'s session moved to Saturday and done there', () => {
    const overrides = [ov('2026-12-09', null), ov('2026-12-12', 'B')];
    expect(run([...W1, '2026-12-07', '2026-12-11', '2026-12-12'], '2026-12-14', overrides)).toEqual({ current: 2, best: 2 });
  });

  it('a rest day taken and shifted does not break it: rest on Wednesday, the session done on Thursday', () => {
    const overrides = [ov('2026-12-09', null), ov('2026-12-10', 'B')];
    expect(run([...W1, '2026-12-07', '2026-12-10', '2026-12-11'], '2026-12-14', overrides)).toEqual({ current: 2, best: 2 });
  });

  it('counts sessions, not weekdays: the same dates with no overrides are also a full week', () => {
    expect(run([...W1, '2026-12-07', '2026-12-10', '2026-12-11'], '2026-12-14')).toEqual({ current: 2, best: 2 });
  });

  it('a short version counts as done', () => {
    const overrides = [ov('2026-12-09', 'B', true)];
    expect(run([...W1, ...W2], '2026-12-14', overrides)).toEqual({ current: 2, best: 2 });
  });

  it('a week the plan left entirely free neither breaks nor extends the streak', () => {
    const free = [ov('2026-12-07', null), ov('2026-12-09', null), ov('2026-12-11', null)];
    expect(run([...W1, ...W3], '2026-12-21', free)).toEqual({ current: 2, best: 2 });
  });

  it('training in a week the plan left free counts as a good week', () => {
    const free = [ov('2026-12-07', null), ov('2026-12-09', null), ov('2026-12-11', null)];
    expect(run([...W1, '2026-12-08', ...W3], '2026-12-21', free)).toEqual({ current: 3, best: 3 });
  });

  it('extra sessions are fine, and two sessions on one day count as two', () => {
    expect(run([...W1, '2026-12-07', '2026-12-07', '2026-12-11'], '2026-12-14').current).toBe(2);
    expect(run([...W1, ...W2, '2026-12-12'], '2026-12-14').current).toBe(2);
  });

  it('ignores sessions from before the program started', () => {
    expect(run(['2026-11-20', '2026-11-25', '2026-11-27'], '2026-11-30')).toEqual({ current: 0, best: 0 });
  });

  it('is zero when today is before the program starts', () => {
    expect(run([...W1], '2026-11-20')).toEqual({ current: 0, best: 0 });
  });

  it('crosses the year end', () => {
    const w5 = ['2026-12-28', '2026-12-30', '2027-01-01'];
    expect(run([...W1, ...W2, ...W3, ...W4, ...w5], '2027-01-04')).toEqual({ current: 5, best: 5 });
  });

  it('a week of completed sessions that spill from Sunday into the next week keeps counting by date', () => {
    // The Friday session done on Sunday 6 Dec still belongs to W1
    expect(run(['2026-11-30', '2026-12-02', '2026-12-06'], '2026-12-07')).toEqual({ current: 1, best: 1 });
  });
});

import { workoutsInRecentWeeks } from './streak';

describe('workoutsInRecentWeeks', () => {
  const input = (done: string[], today: string, overrides: OverrideRow[] = [], weeks = 3, start = START) => workoutsInRecentWeeks({ today, programStart: start, days, overrides, doneDates: done }, weeks);

  it('counts planned sessions up to today and finished sessions in the last 3 weeks', () => {
    // Today is Wed of W3: planned W1 3 + W2 3 + W3 Mon, Wed = 8; done W1 3 + W2 2 + W3 1
    expect(input([...W1, W2[0]!, W2[1]!, W3[0]!], '2026-12-16')).toEqual({ planned: 8, done: 6 });
  });

  it('does not count sessions planned for later this week', () => {
    expect(input([], '2026-12-14')).toEqual({ planned: 7, done: 0 }); // W1 3 + W2 3 + Mon of W3
  });

  it('only looks back as far as the program started', () => {
    expect(input([W3[0]!], '2026-12-14', [], 3, '2026-12-14')).toEqual({ planned: 1, done: 1 });
  });

  it('respects swaps and rest days in the plan', () => {
    const overrides = [ov('2026-12-16', null)]; // Wednesday of W3 is a rest day
    expect(input([], '2026-12-18', overrides)).toEqual({ planned: 8, done: 0 }); // 3 + 3 + Mon, Fri
  });

  it('is zero before the program starts', () => {
    expect(input([], '2026-11-20')).toEqual({ planned: 0, done: 0 });
  });
});

describe('after changing program', () => {
  // W1 to W3 were trained on A, B, C (3 days). In W4 the person moved to a 5-day program.
  const five: PlanDay[] = [0, 1, 2, 3, 4].map((weekday) => ({ id: `n${weekday}`, weekday }));
  const programs = { old: days, new: five };
  const dayProgram: Record<string, string> = { A: 'old', B: 'old', C: 'old', ...Object.fromEntries(five.map((d) => [d.id, 'new'])) };
  const on = (dates: string[], ids: string[]) => dates.map((date, i) => ({ date, dayId: ids[i]! }));
  const old = on([...W1, ...W2, ...W3], ['A', 'B', 'C', 'A', 'B', 'C', 'A', 'B', 'C']);

  it('judges each past week by the program trained that week, so the streak survives', () => {
    const plans = plansByWeek(old, dayProgram, programs);
    const input = { today: '2026-12-22', programStart: START, days: five, overrides: [], doneDates: old.map((s) => s.date) };
    expect(workoutStreak({ ...input, pastPlans: plans })).toEqual({ current: 3, best: 3 });
    expect(workoutStreak(input).current).toBe(0); // what it would be without
    expect(workoutsInRecentWeeks({ ...input, pastPlans: plans }, 3).planned).toBe(8); // 3 + 3, then Mon and Tue of the new one
  });

  it('uses the shorter plan for the week of the change, and the new plan while that week is still going', () => {
    const mixed = [...old, ...on(W4, ['A', 'B', 'n4'])];
    const plans = plansByWeek(mixed, dayProgram, programs);
    const input = { programStart: START, days: five, overrides: [], doneDates: mixed.map((s) => s.date), pastPlans: plans };
    expect(workoutStreak({ ...input, today: '2026-12-25' }).current).toBe(3);
    expect(workoutStreak({ ...input, today: '2026-12-28' }).current).toBe(4);
  });

  it('leaves out sessions with no known program, and programs with no days', () => {
    expect(plansByWeek([{ date: W1[0]!, dayId: null }, { date: W2[0]!, dayId: 'gone' }, { date: W3[0]!, dayId: 'E' }], { E: 'empty' }, { empty: [] })).toEqual({});
  });
});
