import { AppState } from 'react-native';

/** Calls `cb` the next time the app comes back to the front after having left it. Returns a stop function. */
export function appReturns(cb: () => void): () => void {
  let left = false;
  const sub = AppState.addEventListener('change', (s) => {
    if (s !== 'active') left = true;
    else if (left) cb();
  });
  return () => sub.remove();
}
