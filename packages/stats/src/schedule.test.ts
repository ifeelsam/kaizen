import { describe, expect, it } from 'vitest';
import { baseSlot, moveToToday, overrideOps, resolveWeek, restTodayShift, setShort, swapSlots, swapWithNext, weekStartOf, type OverrideOp, type OverrideRow, type PlanDay, type Slot } from './schedule';

// Mon 14 Dec 2026 is a Monday. Sessions A, B, C on Mon, Wed, Fri.
const WEEK = '2026-12-14';
const MON = '2026-12-14', TUE = '2026-12-15', WED = '2026-12-16', THU = '2026-12-17', FRI = '2026-12-18', SAT = '2026-12-19', SUN = '2026-12-20';
const days: PlanDay[] = [
  { id: 'A', weekday: 0 },
  { id: 'B', weekday: 2 },
  { id: 'C', weekday: 4 },
];
const ids = (w: Slot[]) => w.map((s) => s.dayId ?? '-').join('');
const ov = (date: string, dayId: string | null, short = false, id = `o-${date}`): OverrideRow => ({ id, date, dayId, isRest: dayId === null, short });

/** Applies override ops to a list of override rows, like the database would. */
function apply(rows: OverrideRow[], ops: OverrideOp[]): OverrideRow[] {
  let out = [...rows];
  for (const op of ops) {
    if (op.kind === 'remove') out = out.filter((r) => r.id !== op.id);
    else if (op.kind === 'update') out = out.map((r) => (r.id === op.id ? ov(op.slot.date, op.slot.dayId, op.slot.short, op.id) : r));
    else out.push(ov(op.slot.date, op.slot.dayId, op.slot.short, `new-${op.slot.date}`));
  }
  return out;
}

describe('weekStartOf', () => {
  it('is the Monday on or before the date', () => {
    expect(weekStartOf(WED)).toBe(MON);
    expect(weekStartOf(MON)).toBe(MON);
    expect(weekStartOf(SUN)).toBe(MON);
    expect(weekStartOf('2027-01-01')).toBe('2026-12-28'); // across the year end
  });
});

describe('resolveWeek', () => {
  it('lays the program days on their weekdays, and rests on the others', () => {
    const w = resolveWeek(WEEK, days, []);
    expect(w.map((s) => s.date)).toEqual([MON, TUE, WED, THU, FRI, SAT, SUN]);
    expect(ids(w)).toBe('A-B-C--');
    expect(w.every((s) => !s.short)).toBe(true);
  });

  it('lets an override move a session or make a rest day', () => {
    const w = resolveWeek(WEEK, days, [ov(THU, 'B'), ov(WED, null)]);
    expect(ids(w)).toBe('A--BC--');
  });

  it('keeps the short flag from an override', () => {
    expect(resolveWeek(WEEK, days, [ov(WED, 'B', true)])[2]).toEqual({ date: WED, dayId: 'B', short: true });
  });

  it('ignores overrides outside the week', () => {
    expect(ids(resolveWeek(WEEK, days, [ov('2026-12-21', 'C')]))).toBe('A-B-C--');
  });

  it('ignores an override that points at a program day that is gone', () => {
    expect(ids(resolveWeek(WEEK, days, [ov(THU, 'gone'), ov(WED, 'gone')]))).toBe('A-B-C--'); // back to the plan, no day the screen cannot name
  });

  it('ignores program days with no weekday, and lets the first of two on one weekday win', () => {
    const odd: PlanDay[] = [{ id: 'X', weekday: null }, { id: 'A', weekday: 0 }, { id: 'A2', weekday: 0 }];
    expect(ids(resolveWeek(WEEK, odd, []))).toBe('A------');
  });
});

describe('baseSlot', () => {
  it('is rest on a day with no session', () => {
    expect(baseSlot(TUE, days)).toEqual({ date: TUE, dayId: null, short: false });
    expect(baseSlot(WED, days)).toEqual({ date: WED, dayId: 'B', short: false });
  });
});

describe('swapSlots', () => {
  const week = resolveWeek(WEEK, days, []);

  it('exchanges two sessions and returns just the two changed days', () => {
    expect(swapSlots(week, 2, 4, WED)).toEqual([
      { date: WED, dayId: 'C', short: false },
      { date: FRI, dayId: 'B', short: false },
    ]);
  });

  it('moves a session onto a rest day, so the rest day moves too', () => {
    expect(swapSlots(week, 2, 3, WED)).toEqual([
      { date: WED, dayId: null, short: false },
      { date: THU, dayId: 'B', short: false },
    ]);
  });

  it('carries a short version along with its session', () => {
    const shortWeek = resolveWeek(WEEK, days, [ov(WED, 'B', true)]);
    const [a, b] = swapSlots(shortWeek, 2, 4, WED);
    expect(a).toEqual({ date: WED, dayId: 'C', short: false });
    expect(b).toEqual({ date: FRI, dayId: 'B', short: true });
  });

  it('does nothing when swapping a day with itself or two rest days', () => {
    expect(swapSlots(week, 2, 2, WED)).toEqual([]);
    expect(swapSlots(week, 5, 6, WED)).toEqual([]);
  });

  it('never touches a past day', () => {
    expect(() => swapSlots(week, 0, 2, WED)).toThrow(/past/);
    expect(() => swapSlots(week, 2, 1, WED)).toThrow(/past/);
  });

  it('allows today and any later day', () => {
    expect(swapSlots(week, 2, 6, WED).length).toBe(2);
  });
});

describe('swapWithNext', () => {
  const week = resolveWeek(WEEK, days, []);
  it('swaps a day with the one after it', () => {
    expect(swapWithNext(week, 2, WED)!.map((s) => s.dayId)).toEqual([null, 'B']);
  });
  it('is not offered on the last day of the week', () => {
    expect(swapWithNext(week, 6, WED)).toBeNull();
  });
});

describe('restTodayShift', () => {
  it('rests today and pushes the session to the next rest day, which it uses up', () => {
    const week = resolveWeek(WEEK, days, []); // A - B - C - -
    expect(restTodayShift(week, WED)).toEqual([
      { date: WED, dayId: null, short: false },
      { date: THU, dayId: 'B', short: false },
    ]);
  });

  it('shifts every session in between, one day later', () => {
    const full: PlanDay[] = [0, 1, 2, 3, 4, 5].map((w) => ({ id: `d${w}`, weekday: w })); // Mon-Sat train, Sun rest
    const week = resolveWeek(WEEK, full, []);
    const changed = restTodayShift(week, TUE)!;
    const after = week.map((s) => changed.find((c) => c.date === s.date) ?? s);
    expect(ids(after)).toBe('d0-d1d2d3d4d5');
    expect(after[1]!.dayId).toBeNull();
    expect(after[6]!.dayId).toBe('d5');
  });

  it('works when the last day is a session but a rest day sits earlier in the week', () => {
    const d: PlanDay[] = [0, 1, 3, 4, 5, 6].map((w) => ({ id: `d${w}`, weekday: w })); // rest on Wednesday
    const week = resolveWeek(WEEK, d, []);
    const changed = restTodayShift(week, TUE)!;
    const after = week.map((s) => changed.find((c) => c.date === s.date) ?? s);
    expect(after.map((s) => s.dayId)).toEqual(['d0', null, 'd1', 'd3', 'd4', 'd5', 'd6']);
  });

  it('is not offered when no rest day is left this week, so no session is lost', () => {
    const d: PlanDay[] = [0, 1, 2, 3, 4, 5, 6].map((w) => ({ id: `d${w}`, weekday: w }));
    expect(restTodayShift(resolveWeek(WEEK, d, []), WED)).toBeNull();
  });

  it('is not offered when today is already a rest day', () => {
    expect(restTodayShift(resolveWeek(WEEK, days, []), TUE)).toBeNull();
  });

  it('keeps a short flag with the session it belongs to', () => {
    const week = resolveWeek(WEEK, days, [ov(WED, 'B', true)]);
    const changed = restTodayShift(week, WED)!;
    expect(changed).toEqual([
      { date: WED, dayId: null, short: false },
      { date: THU, dayId: 'B', short: true },
    ]);
  });
});

describe('setShort', () => {
  const week = resolveWeek(WEEK, days, []);
  it('turns the short version on and off for a session', () => {
    expect(setShort(week, 2, true, WED)).toEqual([{ date: WED, dayId: 'B', short: true }]);
    const on = resolveWeek(WEEK, days, [ov(WED, 'B', true)]);
    expect(setShort(on, 2, false, WED)).toEqual([{ date: WED, dayId: 'B', short: false }]);
  });
  it('has no short version of a rest day, or of a past day', () => {
    expect(() => setShort(week, 1, true, WED)).toThrow();
    expect(() => setShort(week, 0, true, WED)).toThrow(/past/);
  });
});

describe('overrideOps', () => {
  it('inserts an override where the plan now differs from the base week', () => {
    const ops = overrideOps([{ date: WED, dayId: 'C', short: false }], days, []);
    expect(ops).toEqual([{ kind: 'insert', slot: { date: WED, dayId: 'C', short: false } }]);
  });

  it('updates an existing override instead of adding a second one', () => {
    const ops = overrideOps([{ date: WED, dayId: 'A', short: false }], days, [ov(WED, 'C')]);
    expect(ops).toEqual([{ kind: 'update', id: 'o-' + WED, slot: { date: WED, dayId: 'A', short: false } }]);
  });

  it('removes the override when the plan is back to the base week', () => {
    expect(overrideOps([{ date: WED, dayId: 'B', short: false }], days, [ov(WED, 'C')])).toEqual([{ kind: 'remove', id: 'o-' + WED }]);
  });

  it('does nothing when there is no override and nothing differs', () => {
    expect(overrideOps([{ date: WED, dayId: 'B', short: false }], days, [])).toEqual([]);
  });

  it('keeps an override that only differs by the short flag', () => {
    expect(overrideOps([{ date: WED, dayId: 'B', short: true }], days, [])).toEqual([{ kind: 'insert', slot: { date: WED, dayId: 'B', short: true } }]);
  });

  it('an explicit rest on a rest day is the base, so no override is kept', () => {
    expect(overrideOps([{ date: TUE, dayId: null, short: false }], days, [ov(TUE, 'A')])).toEqual([{ kind: 'remove', id: 'o-' + TUE }]);
  });
});

describe('a swap, then undo, then a swap back, round-trips through the stored overrides', () => {
  it('leaves no overrides once everything is back to the base week', () => {
    let rows: OverrideRow[] = [];
    const before = resolveWeek(WEEK, days, rows);

    const changed = swapSlots(before, 2, 4, WED);
    rows = apply(rows, overrideOps(changed, days, rows));
    const swapped = resolveWeek(WEEK, days, rows);
    expect(ids(swapped)).toBe('A-C-B--');
    expect(rows.length).toBe(2);

    // undo: restore the previous slots of the changed dates
    const previous = changed.map((c) => before.find((s) => s.date === c.date)!);
    rows = apply(rows, overrideOps(previous, days, rows));
    expect(ids(resolveWeek(WEEK, days, rows))).toBe('A-B-C--');
    expect(rows).toEqual([]);
  });

  it('swapping the same pair twice also cancels out', () => {
    let rows: OverrideRow[] = [];
    for (let n = 0; n < 2; n++) {
      const w = resolveWeek(WEEK, days, rows);
      rows = apply(rows, overrideOps(swapSlots(w, 2, 4, WED), days, rows));
    }
    expect(rows).toEqual([]);
  });

  it('a rest-shift followed by its undo leaves the week as it was', () => {
    let rows: OverrideRow[] = [];
    const before = resolveWeek(WEEK, days, rows);
    const changed = restTodayShift(before, WED)!;
    rows = apply(rows, overrideOps(changed, days, rows));
    expect(ids(resolveWeek(WEEK, days, rows))).toBe('A--BC--');
    rows = apply(rows, overrideOps(changed.map((c) => before.find((s) => s.date === c.date)!), days, rows));
    expect(rows).toEqual([]);
  });
});

describe('moveToToday (a session that was not done)', () => {
  const week = resolveWeek(WEEK, days, []); // A - B - C - -  (Mon..Sun)

  it('puts the missed session on today and pushes today\'s session to the next rest day', () => {
    expect(moveToToday(week, 0, WED)).toEqual([
      { date: WED, dayId: 'A', short: false },
      { date: THU, dayId: 'B', short: false },
    ]);
  });

  it('just fills today when today is a rest day', () => {
    expect(moveToToday(week, 0, TUE)).toEqual([{ date: TUE, dayId: 'A', short: false }]);
  });

  it('is not offered when today is busy and no rest day is left to absorb it', () => {
    const d: PlanDay[] = [0, 1, 2, 3, 4, 5, 6].map((w) => ({ id: `d${w}`, weekday: w }));
    expect(moveToToday(resolveWeek(WEEK, d, []), 0, WED)).toBeNull();
  });

  it('does nothing for today itself, and has nothing to move from a rest day', () => {
    expect(moveToToday(week, 2, WED)).toEqual([]);
    expect(moveToToday(week, 1, WED)).toBeNull();
  });

  it('leaves the missed day alone: history is not rewritten', () => {
    expect(moveToToday(week, 0, WED)!.some((s) => s.date === MON)).toBe(false);
  });
});
