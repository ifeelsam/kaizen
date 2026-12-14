import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSyncScheduler } from './scheduler';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
};

describe('createSyncScheduler', () => {
  it('runs once, after the delay, however many times it is asked', async () => {
    const run = vi.fn(async () => {});
    const s = createSyncScheduler(run, 2000);
    s.schedule();
    s.schedule();
    await vi.advanceTimersByTimeAsync(1999);
    s.schedule(); // each ask pushes it back
    await vi.advanceTimersByTimeAsync(1999);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('never runs two syncs at once: a request during a run gets one more run afterwards', async () => {
    const first = deferred();
    const run = vi.fn().mockImplementationOnce(() => first.promise).mockImplementation(async () => {});
    const s = createSyncScheduler(run, 0);
    const a = s.runNow();
    const b = s.runNow();
    const c = s.runNow();
    expect(run).toHaveBeenCalledTimes(1);
    first.resolve();
    await Promise.all([a, b, c]);
    expect(run).toHaveBeenCalledTimes(2); // one trailing run covers everything asked meanwhile
  });

  it('keeps going after a failed run, and does not throw to the caller', async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(undefined);
    const s = createSyncScheduler(run, 0);
    await expect(s.runNow()).resolves.toBeUndefined();
    await s.runNow();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('can be cancelled before it fires', async () => {
    const run = vi.fn(async () => {});
    const s = createSyncScheduler(run, 1000);
    s.schedule();
    s.cancel();
    await vi.advanceTimersByTimeAsync(5000);
    expect(run).not.toHaveBeenCalled();
  });
});
