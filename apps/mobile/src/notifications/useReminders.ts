import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useAppState } from '../state';
import { useSyncStatus } from '../sync/useSync';
import { syncWorkoutReminders } from './schedule';

/** Keeps the scheduled workout reminders in step with the plan: when the app opens, comes back to the front, or the plan changes from a sync. */
export function useReminders() {
  const { app } = useAppState();
  const { dataVersion } = useSyncStatus();
  useEffect(() => {
    const run = () => void syncWorkoutReminders(app.db).catch(() => undefined);
    run();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    return () => sub.remove();
  }, [app, dataVersion]);
}
