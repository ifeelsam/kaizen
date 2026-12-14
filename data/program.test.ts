import { describe, expect, it } from 'vitest';
import { assignWeekdays, buildProgram, firstSessionWeekday, sessionMinutes, setBudget, trimExercises } from './program';
import { exercises, moves, templates } from './index';
import type { Equipment, Template } from './types';

const tpl = (id: string) => templates.find((t) => t.id === id)!;
const sets = (days: ReturnType<typeof buildProgram>) => days.map((d) => d.exercises.reduce((n, e) => n + e.sets, 0));
const EQUIPMENT: Equipment[] = ['gym', 'dumbbells', 'bodyweight'];

describe('setBudget', () => {
  it('is about 2.5 minutes a set after a 5 minute warm-up', () => {
    expect(setBudget(30)).toBe(10);
    expect(setBudget(45)).toBe(16);
    expect(setBudget(60)).toBe(22);
    expect(setBudget(90)).toBe(34);
  });
});

describe('buildProgram', () => {
  it('picks the exercise for the chosen equipment', () => {
    const [a] = buildProgram(tpl('fullbody-2'), 'gym', 90, moves);
    expect(a!.exercises[0]!.exerciseId).toBe('Barbell_Squat');
    const [b] = buildProgram(tpl('fullbody-2'), 'bodyweight', 90, moves);
    expect(b!.exercises[0]!.exerciseId).toBe('Bodyweight_Squat');
  });

  it('drops slots that have no version for that equipment', () => {
    const [push] = buildProgram(tpl('ppl-3'), 'bodyweight', 90, moves);
    const names = push!.exercises.map((e) => e.exerciseId);
    expect(names).not.toContain(null);
    expect(push!.exercises.length).toBe(tpl('ppl-3').days[0]!.slots.length - 2); // no side delts, no chest fly
  });

  it('keeps the authored sets when the session is long enough', () => {
    const t = tpl('upper-lower-4');
    expect(sets(buildProgram(t, 'gym', 90, moves))).toEqual(t.days.map((d) => d.slots.reduce((n, s) => n + s.sets, 0)));
  });

  it('trims to the time budget, shortening accessories before compounds', () => {
    const days = buildProgram(tpl('fullbody-2'), 'gym', 30, moves);
    for (const total of sets(days)) expect(total).toBeLessThanOrEqual(setBudget(30));
    // the first slot is the heavy compound: it keeps the most sets
    const day = days[0]!.exercises;
    expect(day[0]!.sets).toBeGreaterThanOrEqual(day[day.length - 1]!.sets);
  });

  it('never goes below 2 sets an exercise or 3 exercises a day, even for an absurdly short session', () => {
    for (const eq of EQUIPMENT) {
      for (const day of buildProgram(tpl('ppl-6'), eq, 5, moves)) {
        expect(day.exercises.length).toBeGreaterThanOrEqual(3);
        expect(day.exercises.every((e) => e.sets >= 2)).toBe(true);
      }
    }
  });

  it('does not change the template it was given', () => {
    const t: Template = structuredClone(tpl('fullbody-3'));
    const before = JSON.stringify(t);
    buildProgram(t, 'gym', 30, moves);
    expect(JSON.stringify(t)).toBe(before);
  });

  it('only produces exercises that exist, for every template and equipment', () => {
    const ids = new Set(exercises.map((e) => e.id));
    for (const t of templates) for (const eq of EQUIPMENT) for (const d of buildProgram(t, eq, 45, moves)) for (const e of d.exercises) expect(ids.has(e.exerciseId), e.exerciseId).toBe(true);
  });

  it('carries rep range and weight step through', () => {
    const [a] = buildProgram(tpl('fullbody-2'), 'gym', 90, moves);
    expect(a!.exercises[0]).toMatchObject({ repMin: 6, repMax: 10, stepKg: 5 });
  });
});

describe('assignWeekdays (0 = Monday)', () => {
  it('lists the chosen days in order when the start is the first of them', () => {
    expect(assignWeekdays([4, 0, 2], 0)).toEqual([0, 2, 4]);
  });
  it('starts the program on the chosen day and wraps round the week', () => {
    expect(assignWeekdays([0, 2, 4], 2)).toEqual([2, 4, 0]);
    expect(assignWeekdays([0, 2, 4], 4)).toEqual([4, 0, 2]);
  });
  it('moves a start that is not a training day to the next training day', () => {
    expect(assignWeekdays([0, 2, 4], 3)).toEqual([4, 0, 2]);
    expect(assignWeekdays([0, 2, 4], 6)).toEqual([0, 2, 4]);
  });
  it('rejects an empty selection', () => {
    expect(() => assignWeekdays([], 0)).toThrow();
  });
});

describe('firstSessionWeekday', () => {
  it('is today if today is a training day, otherwise the next one, wrapping', () => {
    expect(firstSessionWeekday([0, 2, 4], 2)).toBe(2);
    expect(firstSessionWeekday([0, 2, 4], 3)).toBe(4);
    expect(firstSessionWeekday([0, 2, 4], 5)).toBe(0);
  });
});

describe('sessionMinutes', () => {
  it('is a 5 minute warm-up plus 2.5 minutes a set, rounded', () => {
    expect(sessionMinutes([{ sets: 3 }, { sets: 3 }, { sets: 3 }, { sets: 2 }, { sets: 2 }])).toBe(38); // 13 sets
    expect(sessionMinutes([])).toBe(5);
  });
});

describe('trimExercises', () => {
  const day = [{ sets: 3 }, { sets: 3 }, { sets: 3 }, { sets: 2 }, { sets: 2 }];
  it('trims the later of the biggest exercises first', () => {
    expect(trimExercises(day, 30).map((e) => e.sets)).toEqual([2, 2, 2, 2, 2]);
    expect(trimExercises(day, 35).map((e) => e.sets)).toEqual([3, 3, 2, 2, 2]); // 12 sets fit; only the last 3-set exercise loses one
  });
  it('leaves a session that already fits alone, and does not change its input', () => {
    const before = JSON.stringify(day);
    expect(trimExercises(day, 90)).toEqual(day);
    trimExercises(day, 20);
    expect(JSON.stringify(day)).toBe(before);
  });
  it('keeps extra fields on each exercise', () => {
    expect(trimExercises([{ sets: 3, id: 'a' }, { sets: 3, id: 'b' }, { sets: 3, id: 'c' }], 20).map((e) => e.id)).toEqual(['a', 'b', 'c']);
  });
});
