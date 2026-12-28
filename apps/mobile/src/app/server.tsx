import { router } from 'expo-router';
import { ServerFlow } from '../onboarding/Server';
import { loadSettings } from '../settings/db';
import { useAppState } from '../state';

export default function ServerScreen() {
  const { app, setUnits } = useAppState();
  return <ServerFlow onExit={() => router.back()} onDone={async () => setUnits((await loadSettings(app.db))?.units ?? 'metric')} />;
}
