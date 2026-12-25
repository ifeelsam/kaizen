import { Tabs } from 'expo-router';
import { BottomTabBar } from 'expo-router/js-tabs';
import { View } from 'react-native';
import { Text, type ColorValue } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { color, font } from '../../theme';
import { ActiveWorkoutBar } from '../../ui/ActiveWorkoutBar';
import { Stationary, TabSwiper } from '../../ui/TabSwiper';
import { useLiveWorkout } from '../../workout/live';
import { useOngoingNotification } from '../../workout/ongoing';
import { useReminders } from '../../notifications/useReminders';
import { useActiveWorkout } from '../../workout/useActive';

// The three icons from the design's bottom nav (design/screens/BTrain.dc.html), drawn in the tab's colour.
const ICONS = {
  index: (c: ColorValue) => (
    <>
      <Circle cx={12} cy={12} r={9} stroke={c} />
      <Circle cx={12} cy={12} r={5} stroke={c} />
    </>
  ),
  train: (c: ColorValue) => <Path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12" stroke={c} />,
  progress: (c: ColorValue) => <Path d="M3 17l6-6 4 4 8-8M15 7h6v6" stroke={c} />,
} as const;

const icon = (name: keyof typeof ICONS) =>
  function TabIcon({ color: c, focused }: { color: ColorValue; focused: boolean }) {
    const { active } = useActiveWorkout();
    if (name === 'train' && active && !focused) c = color.pink;
    return (
      <View>
        <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          {ICONS[name](c)}
        </Svg>
        {name === 'train' && active ? <View style={{ position: 'absolute', top: -2, right: -6, width: 9, height: 9, borderRadius: 5, backgroundColor: color.pink, borderWidth: 2, borderColor: color.nav, boxSizing: 'content-box' }} /> : null}
      </View>
    );
  };

const label = (text: string, runningTint = false) =>
  function TabLabel({ focused, color: c }: { focused: boolean; color: ColorValue }) {
    const { active } = useActiveWorkout();
    return <Text style={{ color: runningTint && active && !focused ? color.pink : c, fontFamily: focused ? font.bold : font.semibold, fontSize: 11 }}>{text}</Text>;
  };

export default function TabsLayout() {
  useOngoingNotification();
  useLiveWorkout();
  useReminders();
  return (
    <TabSwiper>
    <Tabs
      tabBar={(props) => (
        <Stationary>
          <View>
            <ActiveWorkoutBar />
            <BottomTabBar {...props} />
          </View>
        </Stationary>
      )}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: color.bg },
        tabBarStyle: { backgroundColor: color.nav, borderTopWidth: 1, borderTopColor: color.surface1 },
        tabBarActiveTintColor: color.text,
        tabBarInactiveTintColor: color.muted,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Today', tabBarIcon: icon('index'), tabBarLabel: label('Today') }} />
      <Tabs.Screen name="train" options={{ title: 'Train', tabBarIcon: icon('train'), tabBarLabel: label('Train', true) }} />
      <Tabs.Screen name="progress" options={{ title: 'Progress', tabBarIcon: icon('progress'), tabBarLabel: label('Progress') }} />
    </Tabs>
    </TabSwiper>
  );
}
