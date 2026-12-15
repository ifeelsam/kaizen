import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { color, font } from '../theme';
import { useUnits } from '../units/useUnits';
import { clock } from '../workout/cursor';
import { elapsedAt, restLeftAt } from '../workout/snapshot';
import { useActiveWorkout } from '../workout/useActive';
import { ExercisePicture } from './ExercisePicture';
import { T } from './Text';

const R = 20;
const CIRC = 2 * Math.PI * R;

/**
 * The dock while a workout is running, the same on every tab: a ring with the exercise (or the rest countdown), what you are
 * on, and a lime + for logging food. Tapping it opens the workout. Replaces the Log food / Weigh in dock until the workout ends.
 */
export function ActiveWorkoutBar() {
  const { active, at } = useActiveWorkout();
  const u = useUnits();
  if (!active) return null;
  const s = active.snapshot;
  const now = Date.now() > at ? Date.now() : at;
  const restLeft = restLeftAt(s, now);
  const resting = s.rest !== null && restLeft > 0;
  const elapsed = elapsedAt(s, now);
  const progress = resting ? restLeft / s.rest!.totalMs : s.setsTotal ? s.setsDone / s.setsTotal : 0;
  const title = resting ? `Resting · ${clock(restLeft)}` : s.currentExerciseName ?? s.name;
  const sub = resting
    ? s.next ? `Next: set ${s.next.setNumber}, ${u.w(s.next.weightKg)} ${u.label} × ${s.next.reps}` : 'Next: finish up'
    : `Set ${s.setNumber} of ${s.setCount} · ${clock(elapsed)} in`;
  const label = resting ? `Resting, ${clock(restLeft)} left. Open workout` : `Resume workout: ${s.currentExerciseName ?? s.name}, set ${s.setNumber} of ${s.setCount}, ${clock(elapsed)} in`;

  return (
    <View style={{ backgroundColor: color.nav, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => router.push({ pathname: '/workout', params: { sessionId: s.id } })}
        style={({ pressed }) => ({ flex: 1, minWidth: 0, height: 64, borderRadius: 32, backgroundColor: color.surfaceDeep2, borderWidth: 1, borderColor: color.surface2, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, transform: [{ scale: pressed ? 0.98 : 1 }] })}
      >
        <View style={{ width: 48, height: 48 }}>
          <Svg width={48} height={48} viewBox="0 0 48 48" style={{ position: 'absolute' }}>
            <Circle cx={24} cy={24} r={R} stroke={color.pinkTrack} strokeWidth={4} fill="none" />
            <Circle cx={24} cy={24} r={R} stroke={color.pink} strokeWidth={4} fill="none" strokeLinecap="round" strokeDasharray={`${Math.max(0.01, progress) * CIRC} ${CIRC}`} transform="rotate(-90 24 24)" />
          </Svg>
          {resting ? (
            <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
              <T v="label" style={{ fontFamily: font.extrabold, fontVariant: ['tabular-nums'] }}>{clock(restLeft)}</T>
            </View>
          ) : (
            <ExercisePicture exerciseId={s.currentExerciseId} iconSize={16} style={{ position: 'absolute', left: 6, top: 6, width: 36, height: 36, borderRadius: 18 }} />
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="strong" style={{ fontSize: 15 }} numberOfLines={1}>{title}</T>
          <T v="muted" style={{ fontSize: 12, fontVariant: ['tabular-nums'] }} numberOfLines={1}>{sub}</T>
        </View>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: color.pink, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#000000" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M18 15l-6-6-6 6" />
          </Svg>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Log food or a weigh-in" onPress={() => router.push('/log')} style={({ pressed }) => ({ width: 58, height: 58, borderRadius: 29, backgroundColor: color.lime, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.95 : 1 }] })}>
        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#000000" strokeWidth={2.6} strokeLinecap="round">
          <Path d="M12 5v14M5 12h14" />
        </Svg>
      </Pressable>
    </View>
  );
}
