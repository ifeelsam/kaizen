import { describe, expect, it } from 'vitest';
import { planWrites } from './writes';

const row = (id: string, updatedAt: number, deleted = false) => ({ id, updatedAt, deleted });
const link = (hcId: string, version: number) => ({ hcId, version });

describe('planWrites', () => {
  it('writes a row that has no link yet', () => {
    expect(planWrites([row('a', 100)], new Map())).toEqual({ upsert: ['a'], remove: [] });
  });

  it('writes again only when the row changed after the last write', () => {
    const links = new Map([['a', link('hc1', 100)]]);
    expect(planWrites([row('a', 100)], links)).toEqual({ upsert: [], remove: [] });
    expect(planWrites([row('a', 101)], links)).toEqual({ upsert: ['a'], remove: [] });
  });

  it('removes a deleted row that was written, and ignores a deleted row that never was', () => {
    const links = new Map([['a', link('hc1', 100)]]);
    expect(planWrites([row('a', 200, true), row('b', 200, true)], links)).toEqual({ upsert: [], remove: ['a'] });
  });

  it('does nothing for no rows', () => {
    expect(planWrites([], new Map())).toEqual({ upsert: [], remove: [] });
  });

  it('keeps each id in at most one list', () => {
    const links = new Map([['a', link('hc1', 100)], ['b', link('hc2', 100)]]);
    const plan = planWrites([row('a', 150), row('b', 150, true), row('c', 10)], links);
    expect(plan).toEqual({ upsert: ['a', 'c'], remove: ['b'] });
  });
});
