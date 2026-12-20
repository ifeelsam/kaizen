/** The three tabs, left to right. Swiping moves along this list. */
export const TAB_PATHS = ['/', '/train', '/progress'] as const;

export const tabIndex = (pathname: string) => TAB_PATHS.indexOf(pathname as (typeof TAB_PATHS)[number]);

/** Past this share of the screen width a drag counts as a swipe; a quicker flick counts at any length. */
const DISTANCE = 0.3;
const FLICK = 700; // px per second

/** Which tab a finished swipe lands on (the same index = spring back). Left goes to the next tab, right to the one before. */
export function swipeOutcome({ index, dx, vx, width }: { index: number; dx: number; vx: number; width: number }): number {
  'worklet'; // runs inside the gesture, on the UI thread
  if (index < 0 || dx === 0) return index;
  const next = dx < 0 ? index + 1 : index - 1;
  if (next < 0 || next >= TAB_PATHS.length) return index;
  const far = Math.abs(dx) >= width * DISTANCE;
  const flick = Math.abs(vx) >= FLICK && Math.sign(vx) === Math.sign(dx);
  return far || flick ? next : index;
}

/** How far the screen moves for a drag of `dx`: all the way where there is a tab to go to, a quarter at either end. */
export function resistance({ index, dx }: { index: number; dx: number }): number {
  'worklet';
  const next = dx < 0 ? index + 1 : index - 1;
  return next < 0 || next >= TAB_PATHS.length ? dx * 0.25 : dx;
}
