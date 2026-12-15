import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useAppState } from '../state';
import { color, font } from '../theme';
import { clock } from '../workout/cursor';
import { loadActiveWorkout, type ActiveWorkout } from '../workout/active';
import { T } from './Text';

/** Shown above the tab bar while a workout is running and minimized: the name, how long it has been going, and a way back in. */
export function ActiveWorkoutBar() {
  const { app } = useAppState();
  const [active, setActive] = useState<ActiveWorkout | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let live = true;
    const tick = async () => {
      const a = await loadActiveWorkout(app.db);
      if (live) {
        setActive(a);
        setNow(Date.now());
      }
    };
    void tick();
    const id = setInterval(() => void tick(), 1000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [app]);

  if (!active) return null;
  const elapsed = Math.max(0, (active.endedAt ?? now) - active.startedAt); // same rule as the workout's own clock
  return (
    <View style={{ backgroundColor: color.nav, paddingHorizontal: 12, paddingTop: 8 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${active.name} is running, ${clock(elapsed)}. Open the workout`}
        onPress={() => router.push({ pathname: '/workout', params: { sessionId: active.id } })}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingHorizontal: 16, borderRadius: 24, backgroundColor: color.surface1, borderWidth: 1, borderColor: color.pinkTrack, transform: [{ scale: pressed ? 0.98 : 1 }] })}
      >
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color.pink }} />
        <T v="strong" style={{ flex: 1, fontSize: 14 }} numberOfLines={1}>{active.name}</T>
        <T v="muted" style={{ fontVariant: ['tabular-nums'] }}>{clock(elapsed)}</T>
        <T v="strong" style={{ fontSize: 14, fontFamily: font.extrabold, color: color.pink }}>Resume ›</T>
      </Pressable>
    </View>
  );
}
