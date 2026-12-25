import { requireOptionalNativeModule } from 'expo';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useUnits } from '../units/useUnits';
import { notificationFor } from './notification';
import { useActiveWorkout } from './useActive';

interface Native {
  requestPermission(): void;
  show(title: string, text: string, atMs: number, countDown: boolean): boolean;
  hide(): void;
}

// iPhone only. Android has its own, drawn from the database by native code: live.ts.
const native = Platform.OS === 'ios' ? requireOptionalNativeModule<Native>('WorkoutNotification') : null;
let asked = false;

/**
 * Keeps the Live Activity in step with the running workout: updated whenever the exercise, set or rest changes, and removed when the
 * workout ends. It stays up while the app is open: iOS only lets an app start one then, and hides it itself while the app is in
 * front. The clock in it ticks on the phone's side, so it stays right with JavaScript asleep.
 */
export function useOngoingNotification() {
  const { active } = useActiveWorkout();
  const { w, label } = useUnits();
  const snapshot = active?.snapshot ?? null;
  // Only what the notification says matters, not the clock: re-post when that text changes.
  const n = snapshot ? notificationFor(snapshot, (kg) => `${w(kg)} ${label}`) : null;
  const key = n ? JSON.stringify(n) : '';

  useEffect(() => {
    if (!native) return;
    if (n && !asked) {
      asked = true;
      native.requestPermission();
    }
    if (n) native.show(n.title, n.text, n.chronometer?.atMs ?? -1, n.chronometer?.countDown ?? false);
    else native.hide();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for `n`
  }, [key]);
}
