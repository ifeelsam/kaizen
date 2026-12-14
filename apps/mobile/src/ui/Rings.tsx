import { useEffect } from 'react';
import Animated, { Easing, useAnimatedProps, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G } from 'react-native-svg';
import { color } from '../theme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const RINGS = [
  { on: color.lime, track: color.limeTrack },
  { on: color.blue, track: color.blueTrack },
  { on: color.pink, track: color.pinkTrack },
] as const;

/**
 * Three concentric activity rings: calories (lime), protein (blue), steps (pink). Fractions are 0 to 1.
 * Large rings (Today) are drawn in, one after another; with reduce-motion on they simply appear.
 * `mini` is the thicker, tighter version used for the seven days on Progress.
 */
export function Rings({ size, fractions, mini = false, label }: { size: number; fractions: [number, number, number]; mini?: boolean; label: string }) {
  const stroke = size * (mini ? 0.1 : 0.0778);
  const radii = mini ? [0.4, 0.275, 0.15] : [0.4333, 0.3222, 0.2111];
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} accessibilityRole="image" accessibilityLabel={label}>
      <G fill="none" strokeWidth={stroke} strokeLinecap="round" transform={`rotate(-90 ${size / 2} ${size / 2})`}>
        {RINGS.map((r, i) => (
          <Ring key={i} cx={size / 2} radius={radii[i]! * size} on={r.on} track={r.track} fraction={fractions[i]!} delay={mini ? 0 : 150 + i * 150} animate={!mini} />
        ))}
      </G>
    </Svg>
  );
}

function Ring({ cx, radius, on, track, fraction, delay, animate }: { cx: number; radius: number; on: string; track: string; fraction: number; delay: number; animate: boolean }) {
  const reduce = useReducedMotion();
  const circumference = 2 * Math.PI * radius;
  const f = Math.max(0, Math.min(1, fraction));
  const p = useSharedValue(animate && !reduce ? 0 : 1);
  useEffect(() => {
    if (animate && !reduce) p.value = withDelay(delay, withTiming(1, { duration: 1300, easing: Easing.bezier(0.3, 0.7, 0.2, 1) }));
    else p.value = 1;
  }, [animate, reduce, delay, p]);
  const props = useAnimatedProps(() => ({ strokeDasharray: [circumference * f * p.value, circumference] }));
  return (
    <>
      <Circle cx={cx} cy={cx} r={radius} stroke={track} />
      {f > 0 ? <AnimatedCircle cx={cx} cy={cx} r={radius} stroke={on} animatedProps={props} /> : null}
    </>
  );
}
