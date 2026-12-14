/**
 * When Health Connect sync runs. `schedule` waits a moment and coalesces (so saving three things in a row syncs once);
 * `runNow` runs straight away. Only one sync runs at a time: asking during a run gets one more run right after it.
 * A failed run is swallowed here (the engine reports its own errors) and never stops the next one.
 */
export function createSyncScheduler(run: () => Promise<unknown>, delayMs: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let current: Promise<void> | null = null;
  let again = false;

  const loop = async () => {
    do {
      again = false;
      try {
        await run();
      } catch {
        // the next run will try again
      }
    } while (again);
  };

  const runNow = (): Promise<void> => {
    if (current) {
      again = true;
      return current;
    }
    current = loop().finally(() => (current = null));
    return current;
  };

  const cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  return {
    runNow,
    cancel,
    schedule() {
      cancel();
      timer = setTimeout(() => {
        timer = null;
        void runNow();
      }, delayMs);
    },
  };
}
