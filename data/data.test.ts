import { describe, expect, it } from 'vitest';
import { exercises, foods, moves, programTypes, templates, type Equipment } from './index';

const EQUIPMENT: Equipment[] = ['gym', 'dumbbells', 'bodyweight'];
const byId = new Map(exercises.map((e) => [e.id, e]));

describe('exercises', () => {
  it('has the library, with unique ids', () => {
    expect(exercises.length).toBeGreaterThan(800);
    expect(new Set(exercises.map((e) => e.id)).size).toBe(exercises.length);
  });

  it('gives each exercise a name, a muscle and instructions text', () => {
    for (const e of exercises) {
      expect(e.name, e.id).toBeTruthy();
      expect(Array.isArray(e.primary) && Array.isArray(e.secondary), e.id).toBe(true);
      expect(Array.isArray(e.instructions) && Array.isArray(e.images), e.id).toBe(true);
    }
    // stretches and some cardio can list no muscle; the strength library must not
    const strength = exercises.filter((e) => e.category === 'strength');
    expect(strength.every((e) => e.primary.length > 0)).toBe(true);
  });
});

describe('program templates', () => {
  it('has unique ids and ids of exercises that exist', () => {
    expect(new Set(templates.map((t) => t.id)).size).toBe(templates.length);
    for (const [key, mv] of Object.entries(moves)) {
      for (const eq of EQUIPMENT) {
        const id = mv[eq];
        if (id !== null) expect(byId.has(id), `${key}.${eq} -> ${id}`).toBe(true);
      }
    }
  });

  it('only uses known moves, with sane sets and rep ranges', () => {
    for (const t of templates) {
      for (const day of t.days) {
        for (const s of day.slots) {
          expect(moves[s.move], `${t.id} ${day.name}: ${s.move}`).toBeDefined();
          expect(s.sets).toBeGreaterThanOrEqual(1);
          expect(s.sets).toBeLessThanOrEqual(6);
          expect(s.repMin).toBeLessThanOrEqual(s.repMax);
          expect(s.stepKg).toBeGreaterThan(0);
        }
      }
    }
  });

  it('covers 2 to 6 days with a recommended split and an alternative, as in the program picker', () => {
    for (const n of [2, 3, 4, 5, 6]) {
      const forDays = templates.filter((t) => t.daysPerWeek === n);
      expect(forDays.filter((t) => t.recommended).length, `${n} days: recommended`).toBe(1);
      expect(forDays.length, `${n} days: total`).toBeGreaterThanOrEqual(2);
    }
    expect(templates.every((t) => t.daysPerWeek === t.days.length && t.days.length === t.weekdays.length)).toBe(true);
  });

  it('offers the 10 program types, each with at least one template, and every template belongs to one', () => {
    expect(programTypes.map((p) => p.id)).toEqual(['fullbody', 'upperlower', 'ppl', 'bodypart', 'strength', 'powersize', 'pushpull', 'chestback', 'torsolimbs', 'mainlifts']);
    expect(programTypes.every((p) => p.name.length > 0 && p.blurb.length > 0)).toBe(true);
    const known = new Set(programTypes.map((p) => p.id));
    expect(templates.every((t) => known.has(t.type)), 'unknown type').toBe(true);
    for (const p of programTypes) expect(templates.some((t) => t.type === p.id), `${p.id}: no template`).toBe(true);
  });

  it('has a template for each type at the day counts it is built for', () => {
    const days = (type: string) => templates.filter((t) => t.type === type).map((t) => t.daysPerWeek).sort();
    expect(days('bodypart')).toEqual([5]);
    expect(days('strength')).toEqual([3, 4]);
    expect(days('powersize')).toEqual([4]);
    expect(days('pushpull')).toEqual([4]);
    expect(days('torsolimbs')).toEqual([4]);
    expect(days('mainlifts')).toEqual([4]);
    expect(days('chestback')).toEqual([3, 6]);
  });

  it('puts each template on increasing weekdays inside Monday to Sunday', () => {
    for (const t of templates) {
      expect(t.weekdays.every((w, i) => w >= 0 && w <= 6 && (i === 0 || w > t.weekdays[i - 1]!)), t.id).toBe(true);
    }
  });

  it('leaves at least 3 exercises per day for every equipment choice and never repeats one in a day', () => {
    for (const t of templates) {
      for (const day of t.days) {
        for (const eq of EQUIPMENT) {
          const ids = day.slots.map((s) => moves[s.move]![eq]).filter((x): x is string => x !== null);
          expect(ids.length, `${t.id} ${day.name} ${eq}`).toBeGreaterThanOrEqual(3);
          expect(new Set(ids).size, `${t.id} ${day.name} ${eq} repeats`).toBe(ids.length);
        }
      }
    }
  });
});

// The hand-written starter list (foods.txt). The Indian tables are checked in catalog.test.ts.
const starter = foods.filter((f) => f.id.startsWith('food-'));

describe('starter foods', () => {
  it('has a few hundred foods with unique ids and names', () => {
    expect(starter.length).toBeGreaterThanOrEqual(200);
    expect(new Set(starter.map((f) => f.id)).size).toBe(starter.length);
    expect(new Set(starter.map((f) => f.name.toLowerCase())).size).toBe(starter.length);
  });

  it('has numbers that add up: kcal is within 20% (or 25 kcal) of 4P + 4C + 9F', () => {
    for (const f of starter) {
      for (const n of [f.kcal100, f.protein100, f.carbs100, f.fat100]) expect(n, f.name).toBeGreaterThanOrEqual(0);
      const atwater = 4 * f.protein100 + 4 * f.carbs100 + 9 * f.fat100;
      expect(Math.abs(f.kcal100 - atwater), `${f.name}: ${f.kcal100} vs ${atwater}`).toBeLessThanOrEqual(Math.max(25, 0.2 * f.kcal100));
      expect(f.protein100 + f.carbs100 + f.fat100, `${f.name} over 100 g`).toBeLessThanOrEqual(100);
    }
  });

  it('has portions with positive grams and no repeated unit', () => {
    for (const f of starter) {
      expect(f.portions.length, `${f.name} needs a portion`).toBeGreaterThan(0);
      expect(f.portions.every((p) => p.grams > 0 && p.unit), f.name).toBe(true);
      expect(new Set(f.portions.map((p) => p.unit)).size, f.name).toBe(f.portions.length);
    }
  });

  it('includes the everyday Indian foods the log needs: roti, katori of dal, rice bowl', () => {
    const roti = foods.find((f) => f.name === 'Roti, plain');
    expect(roti?.portions[0]).toEqual({ unit: 'roti', grams: 40 });
    expect(foods.find((f) => f.name === 'Dal tadka')?.portions.map((p) => p.unit)).toContain('katori');
    expect(foods.find((f) => f.name === 'Rice, white, cooked')?.portions.map((p) => p.unit)).toContain('bowl');
  });
});
