import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { color, font } from '../theme';
import { T } from '../ui/Text';
import { dateNumber, dowName } from './format';

export interface Cell {
  date: string;
  /** Short session name, or 'Rest'. */
  label: string;
  rest: boolean;
  done: boolean;
  /** Changes when what the day holds changes, so the cell can pop. */
  key: string;
}

const GAP = 5;

interface Shared {
  stride: SharedValue<number>;
  firstMovable: SharedValue<number>;
  dragIndex: SharedValue<number>;
  hover: SharedValue<number>;
}

/**
 * Seven day cells. Tap one to see it. Press and hold, then drag it onto another to swap them.
 * Past days cannot be moved or dropped on. Swapping for screen-reader users is on the fix chips under the card.
 */
export function WeekStrip({ cells, today, selected, onSelect, onSwap }: { cells: Cell[]; today: string; selected: number; onSelect: (i: number) => void; onSwap: (a: number, b: number) => void }) {
  const stride = useSharedValue(50);
  const firstMovable = useSharedValue(0);
  const dragIndex = useSharedValue(-1);
  const hover = useSharedValue(-1);
  const todayIndex = cells.findIndex((c) => c.date === today);
  useEffect(() => {
    firstMovable.value = Math.max(0, todayIndex);
  }, [todayIndex, firstMovable]);
  const shared: Shared = { stride, firstMovable, dragIndex, hover };

  return (
    <View
      onLayout={(e) => {
        stride.value = (e.nativeEvent.layout.width + GAP) / 7; // 7 cells and 6 gaps fill the width
      }}
      style={{ flexDirection: 'row', gap: GAP }}
    >
      {cells.map((c, i) => (
        <DayCell key={c.date} i={i} cell={c} isToday={c.date === today} past={c.date < today} selected={selected === i} shared={shared} onSelect={onSelect} onSwap={onSwap} />
      ))}
    </View>
  );
}

function DayCell({ i, cell, isToday, past, selected, shared, onSelect, onSwap }: { i: number; cell: Cell; isToday: boolean; past: boolean; selected: boolean; shared: Shared; onSelect: (i: number) => void; onSwap: (a: number, b: number) => void }) {
  const reduce = useReducedMotion();
  const { stride, firstMovable, dragIndex, hover } = shared;
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const pop = useSharedValue(1);

  // Pop when what the day holds changes (not on first show).
  const lastKey = useRef(cell.key);
  useEffect(() => {
    if (lastKey.current === cell.key) return;
    lastKey.current = cell.key;
    if (!reduce) pop.value = withSequence(withTiming(0.7, { duration: 0 }), withSpring(1, { damping: 12 }));
  }, [cell.key, reduce, pop]);

  const pan = Gesture.Pan()
    .enabled(!past)
    .activateAfterLongPress(200)
    .onStart(() => {
      dragIndex.value = i;
      hover.value = i;
    })
    .onUpdate((e) => {
      tx.value = e.translationX;
      ty.value = e.translationY;
      const over = Math.max(0, Math.min(6, Math.round(i + e.translationX / stride.value)));
      hover.value = over >= firstMovable.value ? over : -1; // past days are not drop targets
    })
    .onEnd(() => {
      const h = hover.value;
      if (h >= 0 && h !== i) scheduleOnRN(onSwap, i, h);
    })
    .onFinalize(() => {
      dragIndex.value = -1;
      hover.value = -1;
      tx.value = reduce ? 0 : withSpring(0);
      ty.value = reduce ? 0 : withSpring(0);
    });
  const tap = Gesture.Tap().onEnd((_e, ok) => {
    if (ok) scheduleOnRN(onSelect, i);
  });

  const outer = useAnimatedStyle(() => {
    const dragging = dragIndex.value === i;
    return { zIndex: dragging ? 10 : 0, transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: pop.value * (dragging ? 1.06 : 1) }] };
  });
  const isTarget = useAnimatedStyle(() => ({ borderColor: hover.value === i && dragIndex.value !== i ? color.lime : 'transparent' }));

  const bg = cell.done ? color.pink : cell.rest ? 'transparent' : color.surface1;
  const fg = cell.done ? '#000000' : cell.rest ? color.muted : color.text;
  const border = isToday ? { borderWidth: 2, borderColor: color.text, borderStyle: 'solid' as const } : cell.rest ? { borderWidth: 1.5, borderColor: '#3A3A3C', borderStyle: 'dashed' as const } : { borderWidth: 1.5, borderColor: 'transparent', borderStyle: 'solid' as const };
  const dow = dowName(cell.date);

  return (
    <GestureDetector gesture={Gesture.Race(pan, tap)}>
      <Animated.View
        accessible
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={`${dow} ${dateNumber(cell.date)}, ${cell.rest ? 'rest' : cell.label}${cell.done ? ', done' : ''}${isToday ? ', today' : ''}`}
        style={[{ flex: 1, padding: 2, borderRadius: 19, borderWidth: 2, borderColor: selected ? color.lime : 'transparent', opacity: past && cell.rest ? 0.5 : 1 }, outer]}
      >
        <View style={[{ height: 76, borderRadius: 16, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', gap: 4 }, border]}>
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: -1.5, left: -1.5, right: -1.5, bottom: -1.5, borderRadius: 16, borderWidth: 1.5 }, isTarget]} />
          <T v="label" style={{ color: fg, opacity: 0.75, fontSize: 11, fontFamily: font.bold }}>{dow.charAt(0)}</T>
          <T v="label" style={{ color: fg, fontSize: 17, fontFamily: font.extrabold, lineHeight: 18 }}>{dateNumber(cell.date)}</T>
          <T v="label" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: fg, fontSize: 10, fontFamily: font.bold }}>{cell.done ? 'Done' : cell.label}</T>
        </View>
      </Animated.View>
    </GestureDetector>
  );
}
