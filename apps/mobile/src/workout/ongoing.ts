import { requireOptionalNativeModule } from 'expo';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { useUnits } from '../units/useUnits';
import { notificationFor } from './notification';
import { useActiveWorkout } from './useActive';

interface Native {
  canPost(): boolean;
  requestPermission(): void;
  show(title: string, text: string, atMs: number, countDown: boolean): boolean;
  hide(): void;
}

// Android: an ongoing notification. iPhone: a Live Activity on the Lock Screen. Elsewhere there is no module and nothing happens.
const native = requireOptionalNativeModule<Native>('WorkoutNotification');
// iOS only lets an app start a Live Activity while it is open, and hides it itself while the app is in front, so there it stays up.
const whileOpen = Platform.OS === 'ios';
let asked = false;

/**
 * Keeps an ongoing notification in step with the running workout: shown while the app is in the background (the app's own
 * workout bar covers the foreground), updated whenever the exercise, set or rest changes, and removed when the workout ends.
 * The clock in it ticks on the phone's side, so it stays right with JavaScript asleep.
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
    const apply = (state: string) => {
      if (n && (whileOpen || state !== 'active')) native.show(n.title, n.text, n.chronometer?.atMs ?? -1, n.chronometer?.countDown ?? false);
      else native.hide();
    };
    apply(AppState.currentState ?? 'active');
    const sub = AppState.addEventListener('change', apply);
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for `n`
  }, [key]);
}
