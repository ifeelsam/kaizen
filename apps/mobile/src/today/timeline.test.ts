import { describe, expect, it } from 'vitest';
import { buildTimeline } from './timeline';

const at = (h: number, m = 0) => new Date(2026, 11, 14, h, m).getTime();
const meal = (h: number, names: string[], kcal: number, slot: 'breakfast' | 'lunch' | 'snack' | 'dinner' | null = null, m = 0) => ({ id: `m${h}`, slot, at: at(h, m), names, kcal });
const kinds = (t: ReturnType<typeof buildTimeline>) => t.map((i) => i.kind);

describe('buildTimeline', () => {
  it('puts what already happened in time order, then the now marker', () => {
    const t = buildTimeline({
      now: at(18, 10),
      meals: [meal(13, ['Rajma chawal'], 520.4), meal(8, ['Chai', 'aloo parathas'], 540)],
      weighIns: [{ id: 'w', at: at(7, 5), kg: 82.4 }],
      sessions: [],
      planned: null,
    });
    expect(t.slice(0, 4).map((i) => i.kind)).toEqual(['weigh-in', 'meal', 'meal', 'now']);
    expect(t[0]).toMatchObject({ title: 'Weigh-in', value: '82.4 kg' });
    expect(t[1]).toMatchObject({ title: 'Chai, aloo parathas', value: '540' });
    expect(t[2]).toMatchObject({ title: 'Rajma chawal', value: '520' });
  });

  it('shows a weigh-in in pounds when that is the unit', () => {
    const t = buildTimeline({ now: at(12), meals: [], weighIns: [{ id: 'w', at: at(7), kg: 80 }], sessions: [], planned: null, units: 'imperial' });
    expect(t[0]).toMatchObject({ title: 'Weigh-in', value: '176.4 lb' });
  });

  it('shows a finished workout where it happened', () => {
    const t = buildTimeline({ now: at(20), meals: [], weighIns: [], sessions: [{ id: 's', at: at(18, 30), endedAt: at(19, 17), name: 'Pull', minutes: 47, sets: 17, records: 1 }], planned: null });
    expect(t[0]).toMatchObject({ kind: 'workout-done', name: 'Pull', minutes: 47, sets: 17, records: 1, id: 's', at: at(18, 30), endedAt: at(19, 17) });
  });

  it('shows a walk or run from another app in time order', () => {
    const t = buildTimeline({ now: at(20), meals: [meal(8, ['Chai'], 100)], weighIns: [], sessions: [], activities: [{ id: 'a', at: at(7), title: 'Walk', minutes: 35 }], planned: null });
    expect(t.slice(0, 2)).toMatchObject([{ kind: 'activity', title: 'Walk', value: '35 min' }, { kind: 'meal' }]);
  });

  it('shows today\'s planned workout after the now marker', () => {
    const t = buildTimeline({ now: at(18, 10), meals: [meal(8, ['Chai'], 100)], weighIns: [], sessions: [], planned: { dayId: 'd', name: 'Pull', sub: '6 exercises · 45 min' } });
    expect(kinds(t).slice(0, 3)).toEqual(['meal', 'now', 'workout-planned']);
  });

  it('with nothing logged it is just now, the plan and the next meal to log', () => {
    const t = buildTimeline({ now: at(7), meals: [], weighIns: [], sessions: [], planned: { dayId: 'd', name: 'Push', sub: 'x' } });
    expect(kinds(t)).toEqual(['now', 'workout-planned', 'meal-prompt']);
    expect(t[2]).toMatchObject({ slot: 'breakfast' });
  });

  it.each([
    [7, 'breakfast'],
    [10, 'lunch'],
    [14, 'snack'],
    [18, 'dinner'],
  ])('at %i:00 the next meal to log is %s', (hour, slot) => {
    const t = buildTimeline({ now: at(hour), meals: [], weighIns: [], sessions: [], planned: null });
    expect(t.find((i) => i.kind === 'meal-prompt')).toMatchObject({ slot });
  });

  it('skips a meal that is already logged and offers the following one', () => {
    const t = buildTimeline({ now: at(7), meals: [meal(7, ['Poha'], 200, 'breakfast')], weighIns: [], sessions: [], planned: null });
    expect(t.find((i) => i.kind === 'meal-prompt')).toMatchObject({ slot: 'lunch' });
  });

  it('offers nothing late in the evening: no nagging about meals that have gone by', () => {
    const t = buildTimeline({ now: at(21, 30), meals: [], weighIns: [], sessions: [], planned: null });
    expect(kinds(t)).toEqual(['now']);
  });

  it('keeps a meal logged for a time after now below the marker', () => {
    const t = buildTimeline({ now: at(9), meals: [meal(9, ['Chai'], 50, null, 30)], weighIns: [], sessions: [], planned: null });
    expect(kinds(t).slice(0, 2)).toEqual(['now', 'meal']);
  });

  describe('a workout in progress', () => {
    const active = { id: 'live', at: at(14, 43), name: 'Legs' };

    it('sits where it started, between what came before and the now marker, in place of the plan', () => {
      const t = buildTimeline({ now: at(14, 50), meals: [meal(8, ['Chai'], 100)], weighIns: [{ id: 'w', at: at(13, 35), kg: 80 }], sessions: [], active, planned: { dayId: 'd', name: 'Legs', sub: 'x' } });
      expect(kinds(t).slice(0, 4)).toEqual(['meal', 'weigh-in', 'workout-active', 'now']);
      expect(t[2]).toMatchObject({ id: 'live', name: 'Legs', at: at(14, 43) });
      expect(kinds(t)).not.toContain('workout-planned');
    });

    it('is found among later-logged items by its start time, not its position in the input', () => {
      const t = buildTimeline({ now: at(15), meals: [meal(14, ['Snack'], 100, null, 55)], weighIns: [], sessions: [], active, planned: null });
      expect(kinds(t).slice(0, 3)).toEqual(['workout-active', 'meal', 'now']);
    });

    it('with no workout running the plan is shown as before', () => {
      const t = buildTimeline({ now: at(7), meals: [], weighIns: [], sessions: [], active: null, planned: { dayId: 'd', name: 'Push', sub: 'x' } });
      expect(kinds(t)).toEqual(['now', 'workout-planned', 'meal-prompt']);
    });

    it('a finished workout and one running together are both shown (a second session the same day)', () => {
      const t = buildTimeline({ now: at(20), meals: [], weighIns: [], sessions: [{ id: 's', at: at(8), endedAt: at(9), name: 'Run', minutes: 60, sets: 0, records: 0 }], active, planned: null });
      expect(kinds(t).slice(0, 3)).toEqual(['workout-done', 'workout-active', 'now']);
    });
  });
});
