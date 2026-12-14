import { createContext, useContext } from 'react';
import type { App } from './db/open';

export interface AppState {
  app: App;
  onboarded: boolean;
  /** Called once onboarding has saved; the router then moves from onboarding to the tabs. */
  finishOnboarding: () => void;
}

export const AppContext = createContext<AppState | null>(null);

export function useAppState(): AppState {
  const s = useContext(AppContext);
  if (!s) throw new Error('useAppState outside the app provider');
  return s;
}
