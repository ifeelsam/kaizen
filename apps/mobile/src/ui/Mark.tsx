import { G, Path, Svg } from 'react-native-svg';

/** The spiral of the app icon (assets/icon.svg), inner arm first, on its 100 x 100 canvas. Its middle is at 48, 46.6. */
const ARMS = [
  { stroke: '#FF5C8A', d: 'M51.5 45.7L52 45.5L52.5 45.3L53.1 45.2L53.7 45.2L54.3 45.3L54.9 45.4L55.5 45.6L56.1 46L56.8 46.3L57.3 46.8L57.8 47.4L58.3 48L58.7 48.7L59 49.4L59.3 50.2L59.5 51.1L59.5 52L59.5 52.9L59.3 53.9L59.1 54.8L58.7 55.7L58.2 56.6L57.6 57.5L56.9 58.3L56.1 59L55.2 59.7L54.2 60.3L53.1 60.7L52 61.1L50.8 61.3L49.5 61.4L48.3 61.3L47 61.1L45.7 60.8L44.5 60.3L43.3 59.7L42.1 58.9L41 58L40 57L39.1 55.8' },
  { stroke: '#4FC3FF', d: 'M39.1 55.8L38.4 54.6L37.8 53.2L37.3 51.8L36.9 50.4L36.8 48.8L36.7 47.3L36.9 45.7L37.2 44.1L37.7 42.6L38.3 41L39.1 39.6L40.1 38.2L41.3 36.9L42.6 35.7L44 34.7L45.5 33.8L47.2 33L48.9 32.4L50.8 32L52.6 31.8L54.5 31.8L56.5 32L58.4 32.4L60.3 33L62.1 33.8L63.9 34.9L65.5 36L67.1 37.4L68.5 39L69.7 40.7L70.8 42.6L71.7 44.5L72.4 46.6L72.8 48.8L73.1 51L73.1 53.3L72.8 55.5L72.4 57.8L71.7 60L70.7 62.2' },
  { stroke: '#D7FF3F', d: 'M70.7 62.2L69.5 64.2L68.1 66.2L66.5 68L64.7 69.6L62.7 71.1L60.5 72.3L58.2 73.4L55.8 74.2L53.3 74.7L50.7 75L48.1 75L45.5 74.7L42.9 74.2L40.3 73.4L37.8 72.3L35.5 70.9L33.2 69.3L31.2 67.5L29.3 65.4L27.6 63.1L26.1 60.7L25 58.1L24.1 55.3L23.4 52.5L23.1 49.5L23.1 46.6L23.4 43.6L23.9 40.7L24.9 37.8L26.1 35L27.6 32.3L29.4 29.7L31.4 27.4L33.8 25.2L36.3 23.4L39 21.7L42 20.4L45 19.3L48.2 18.6L51.5 18.2' },
];

/** The spiral as part of another drawing. `tint` draws it in one colour. */
export const MarkPaths = ({ tint }: { tint?: string }) => (
  <G fill="none" strokeWidth={6.45} strokeLinecap="round" strokeLinejoin="round">
    {ARMS.map((a) => <Path key={a.stroke} d={a.d} stroke={tint ?? a.stroke} />)}
  </G>
);

/** Kaizen's logo without the black tile. */
export const Mark = ({ size }: { size: number }) => (
  <Svg width={size} height={size} viewBox="15.5 14 65 65">
    <MarkPaths />
  </Svg>
);
