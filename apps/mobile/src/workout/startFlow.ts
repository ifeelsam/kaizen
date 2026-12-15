import { Alert } from 'react-native';
import type { Store } from '../db/store';
import type { Db } from '../db/types';
import { WorkoutRunningError, startWorkout } from './db';
import { refreshActiveWorkout } from './useActive';

type Args = { dayId: string; date: string; short: boolean };

/**
 * Starts a workout. If another one is running, asks whether to finish it or throw it away first. Resolves to the new
 * session's id, or null if the person backed out.
 */
export async function startWorkoutAsking(db: Db, store: Store, args: Args): Promise<string | null> {
  const go = async (replace?: 'finish' | 'discard') => {
    const id = await startWorkout(db, store, { ...args, now: Date.now(), replace });
    void refreshActiveWorkout();
    return id;
  };
  try {
    return await go();
  } catch (e) {
    if (!(e instanceof WorkoutRunningError)) throw e;
    const name = e.running.name;
    return new Promise((resolve, reject) => {
      const run = (replace: 'finish' | 'discard') => go(replace).then(resolve, reject);
      Alert.alert(`${name} is still running`, 'Finish it, or discard it, to start this one.', [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
        { text: 'Discard it', style: 'destructive', onPress: () => void run('discard') },
        { text: 'Finish it', onPress: () => void run('finish') },
      ], { cancelable: true, onDismiss: () => resolve(null) });
    });
  }
}
