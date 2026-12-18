import { createContext, useContext } from 'react';
import type { App } from './db/open';
import type { Units } from './units/convert';

export interface AppState {
  app: App;
  onboarded: boolean;
  /** The weight unit shown on screen. Stored weights are always kg. */
  units: Units;
  setUnits: (u: Units) => void;
  /** Called once onboarding has saved; the router then moves from onboarding to the tabs. */
  finishOnboarding: () => void;
  /** Called after everything was deleted; the router then goes back to onboarding. */
  startOver: () => void;
}

export const AppContext = createContext<AppState | null>(null);

export function useAppState(): AppState {
  const s = useContext(AppContext);
  if (!s) throw new Error('useAppState outside the app provider');
  return s;
}
