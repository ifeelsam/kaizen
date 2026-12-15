import { describe, expect, it } from 'vitest';
import cases from '../../../../api/merge-cases.json';
import { merge } from './merge';

type Case = (typeof cases.cases)[number];
const asRow = (r: Case['in'] | null) => (r ? { updated_at: r.updated_at, deleted: r.deleted, data: r.data } : null);

// The same cases the Go server runs (api/merge-cases.json): if the two sides ever disagree, one of the suites fails.
describe('merge, shared cases with the server', () => {
  for (const c of cases.cases) {
    it(c.name, () => {
      const out = merge(asRow(c.have), asRow(c.in)!);
      expect(out.changed).toBe(c.changed);
      expect(out.keep).toEqual(asRow(c.keep));
    });
  }
});

describe('merge is order independent', () => {
  const t0 = 1_800_000_000_000;
  const edits = [
    { updated_at: t0, deleted: false, data: { a: 1 } },
    { updated_at: t0 + 10, deleted: false, data: { a: 2 } },
    { updated_at: t0 + 20, deleted: true, data: { a: 3 } },
    { updated_at: t0 + 30, deleted: false, data: { a: 4 } },
  ];
  const final = (order: number[]) => order.reduce<(typeof edits)[number] | null>((have, i) => merge(have, edits[i]!).keep, null);

  it('ends in the same state whatever order the edits arrive in', () => {
    const want = final([0, 1, 2, 3]);
    expect(want?.deleted).toBe(true);
    for (const order of [[3, 2, 1, 0], [2, 0, 3, 1], [1, 3, 0, 2], [2, 3, 1, 0], [0, 2, 1, 3]]) {
      expect(final(order)).toEqual(want);
    }
  });
});
