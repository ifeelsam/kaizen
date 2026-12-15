import type { HealthBridge, Permission } from './types';

/**
 * Asks for Health Connect permissions and returns what is actually granted afterwards.
 * The system permission screens are another app on top of ours, and the "result" can be lost on the way back
 * (the request then never finishes), so this also checks the granted list when the app returns to the front,
 * and uses whichever answer comes first. `onReturn` is the "app came back" listener (see appReturns.ts).
 */
export async function askPermissions(bridge: HealthBridge, wanted: Permission[], opts: { onReturn: (cb: () => void) => () => void; settleMs?: number }): Promise<Permission[]> {
  const onReturn = opts.onReturn;
  const settleMs = opts.settleMs ?? 600;
  let stop = () => {};
  const afterReturn = new Promise<Permission[]>((resolve, reject) => {
    stop = onReturn(() => {
      // give Health Connect a moment to record the choice before asking what it holds
      setTimeout(() => bridge.granted().then(resolve, reject), settleMs);
    });
  });
  const request = bridge.requestPermissions(wanted).then(
    () => bridge.granted(), // whatever the request reports, trust the list Health Connect holds
    () => bridge.granted(),
  );
  try {
    return await Promise.race([request, afterReturn]);
  } finally {
    stop();
  }
}
