import { localDate, weekStartOf } from '@fitness/stats';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useSyncStatus } from '../sync/useSync';
import { useAppState } from '../state';
import { activeSession } from '../workout/db';
import { loadWeek, type WeekData } from './queries';

/** This week's plan. Reloads whenever the tab gains focus, so a new day or a finished workout shows up. */
export function useWeek() {
  const { app } = useAppState();
  const [today, setToday] = useState(() => localDate(new Date()));
  const [active, setActive] = useState<{ id: string; date: string; programDayId: string | null } | null>(null);
  const [data, setData] = useState<WeekData | null | undefined>(undefined); // undefined = loading
  const { dataVersion } = useSyncStatus(); // a sync that brought in rows reloads the week
  const refresh = useCallback(async () => {
    const t = localDate(new Date());
    setToday(t);
    setActive(await activeSession(app.db));
    setData(await loadWeek(app.db, weekStartOf(t)));
  }, [app]);
  useEffect(() => {
    void refresh(); // also on mount: the focus effect alone does not fire for the first screen after onboarding
  }, [refresh, dataVersion]);
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  return { today, data, active, refresh };
}
