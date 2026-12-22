import Svg, { Path } from 'react-native-svg';
import { color } from '../theme';

// Back arrows, + and − are drawn, not typed. A typed "‹" or "+" sits on the text baseline and rides low in its button;
// a drawn one is centred by the button like any other view.
const PATHS = {
  back: 'M15 6l-6 6 6 6',
  next: 'M9 6l6 6-6 6',
  down: 'M6 9l6 6 6-6',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6L6 18',
  scan: 'M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M7 8v8M10 8v8M13 8v8M17 8v8',
} as const;

export function Glyph({ name, size = 20, stroke = color.text, width = 2.6 }: { name: keyof typeof PATHS; size?: number; stroke?: string; width?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
      <Path d={PATHS[name]} />
    </Svg>
  );
}
