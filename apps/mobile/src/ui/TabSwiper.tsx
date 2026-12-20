import { router, usePathname, type Href } from 'expo-router';
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { resistance, swipeOutcome, TAB_PATHS, tabIndex } from './swipeTabs';

const OffsetContext = createContext<SharedValue<number> | null>(null);

/**
 * Swipe left and right to move between the tabs. The screen follows the finger (and gives way a little at either end);
 * let go far enough, or flick, and it slides out while the next tab slides in. Vertical scrolling is untouched: the swipe
 * only starts on a clearly sideways move. Wrap the whole tab navigator in this; the tab bar uses <Stationary> so it stays put.
 */
export function TabSwiper({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const index = tabIndex(pathname);
  const { width } = useWindowDimensions();
  const x = useSharedValue(0);
  const reduce = useReducedMotion();
  const entering = useRef<number | null>(null); // which side the next tab comes in from: +1 right, -1 left

  // The new tab is on screen: bring it in from the side the old one left towards.
  useEffect(() => {
    const from = entering.current;
    if (from === null) return;
    entering.current = null;
    x.value = from * width;
    x.value = withTiming(0, { duration: 200, easing: Easing.out(Easing.cubic) });
  }, [pathname, width, x]);

  const go = (to: number, exit: number) => {
    entering.current = reduce ? null : -exit;
    if (reduce) x.value = 0;
    router.navigate(TAB_PATHS[to] as Href);
    // If the route did not change for some reason, never leave the screen parked off to the side.
    setTimeout(() => {
      if (entering.current !== null) {
        entering.current = null;
        x.value = withTiming(0, { duration: 160 });
      }
    }, 600);
  };

  const pan = Gesture.Pan()
    .enabled(index >= 0)
    .activeOffsetX([-24, 24])
    .failOffsetY([-16, 16])
    .onUpdate((e) => {
      x.value = resistance({ index, dx: e.translationX });
    })
    .onEnd((e) => {
      const to = swipeOutcome({ index, dx: e.translationX, vx: e.velocityX, width });
      if (to === index) {
        x.value = withSpring(0, { damping: 22, stiffness: 240 });
        return;
      }
      const exit = to > index ? -1 : 1;
      if (reduce) {
        scheduleOnRN(go, to, exit);
        return;
      }
      x.value = withTiming(exit * width, { duration: 140, easing: Easing.in(Easing.quad) }, (finished) => {
        if (finished) scheduleOnRN(go, to, exit);
      });
    })
    .onFinalize((_e, success) => {
      if (!success) x.value = withSpring(0, { damping: 22, stiffness: 240 });
    });

  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <OffsetContext.Provider value={x}>
      <GestureDetector gesture={pan}>
        <Animated.View style={[{ flex: 1 }, style]}>{children}</Animated.View>
      </GestureDetector>
    </OffsetContext.Provider>
  );
}

/** Keeps its children where they are while the screens above slide: it cancels the swipe's offset. For the tab bar. */
export function Stationary({ children }: { children: ReactNode }) {
  const x = useContext(OffsetContext);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x ? -x.value : 0 }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}
