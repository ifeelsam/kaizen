import { describe, expect, it } from 'vitest';
import { createUuidv7 } from '@fitness/stats';

const re = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('uuidv7', () => {
  // fresh generator per test: it keeps clock state so ids never go backwards
  const gen = () => createUuidv7();
  it('has version 7 and the RFC variant', () => {
    expect(gen()(1_700_000_000_000)).toMatch(re);
  });

  it('puts the millisecond timestamp in the first 48 bits', () => {
    const ms = 1_700_000_000_000;
    const id = gen()(ms).replace(/-/g, '');
    expect(parseInt(id.slice(0, 12), 16)).toBe(ms);
  });

  it('sorts by time as a string', () => {
    const next = gen();
    const ids = [1000, 2000, 3000].map((t) => next(t));
    expect([...ids].sort()).toEqual(ids);
  });

  it('is unique and increasing for many ids in the same millisecond', () => {
    const next = gen();
    const ids = Array.from({ length: 5000 }, () => next(1_700_000_000_000));
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(ids);
  });

  it('keeps increasing if the clock goes backwards', () => {
    const next = gen();
    const a = next(2000);
    const b = next(1000);
    expect(b > a).toBe(true);
  });
});
