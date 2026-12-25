import { router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View, type TextStyle } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedProps, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { color, font } from '../theme';
import { liveNative, pressLive, useLive, type Live, type Press } from '../workout/live';
import { ExercisePicture } from './ExercisePicture';

// The design's numbers (canvas page "Live workout"), in dp.
const CARD = { width: 366, height: 212, radius: 40 };
const PILL = 32;
const GREY = '#D2D2D8';
const GLASS = 'rgba(255,255,255,0.13)';
const SPRING = { stiffness: 260, damping: 21.6 }; // passes its size by 6% and settles in 0.6 s
const RING = 2 * Math.PI * 8.5;
const HIDDEN_ON = ['/workout', '/done', '/scan']; // the first two already say all of it; the camera needs the whole screen
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const isResting = (l: Live) => l.phase === 'RESTING';
const isSet = (l: Live) => l.phase === 'LIFTING' || l.phase === 'READY';

/** Time left as m:ss. It rounds up, so it reads 0:00 only when the rest is over. */
function useCountdown(endsAt: number): string {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!endsAt) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [endsAt]);
  const s = Math.max(0, Math.ceil((endsAt - now) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Each digit in its own box, so nothing shifts as they change. */
function Digits({ text, style }: { text: string; style: TextStyle & { fontSize: number } }) {
  return (
    <View style={{ flexDirection: 'row' }}>
      {[...text].map((c, i) => (
        <Text key={i} allowFontScaling={false} style={[style, { width: style.fontSize * (c === ':' ? 0.27 : 0.62), textAlign: 'center' }]}>{c}</Text>
      ))}
    </View>
  );
}

/** A part per set while lifting, the rest running out, or a whole ring in lime. */
function Ring({ live, left }: { live: Live; left: SharedValue<number> }) {
  const rest = useAnimatedProps(() => ({ strokeDasharray: [Math.max(0.01, left.value * RING), RING + 7] }));
  const n = live.setCount;
  const part = RING / n;
  const dash = n === 1 ? RING : Math.max(1, part - 6.94); // the round ends fill 3 of the gap
  return (
    <Svg width={22} height={22} viewBox="0 0 22 22">
      {live.phase === 'LIFTING' && n <= 6 ? (
        Array.from({ length: n }, (_, i) => (
          <Circle key={i} cx={11} cy={11} r={8.5} fill="none" strokeWidth={3} strokeLinecap="round" transform="rotate(-90 11 11)" stroke={i < live.setsDoneHere ? color.pink : i === live.setsDoneHere ? color.text : '#3A3A40'} strokeDasharray={[dash, RING]} strokeDashoffset={-(i * part + (part - dash) / 2)} />
        ))
      ) : live.phase === 'LIFTING' ? (
        <>
          <Circle cx={11} cy={11} r={8.5} fill="none" strokeWidth={3} stroke="#3A3A40" />
          <Circle cx={11} cy={11} r={8.5} fill="none" strokeWidth={3} strokeLinecap="round" transform="rotate(-90 11 11)" stroke={color.pink} strokeDasharray={[(RING * live.setsDoneHere) / n + 0.01, RING]} />
        </>
      ) : isResting(live) ? (
        <>
          <Circle cx={11} cy={11} r={8.5} fill="none" strokeWidth={3} stroke="#4A1C2B" />
          <AnimatedCircle cx={11} cy={11} r={8.5} fill="none" strokeWidth={3} strokeLinecap="round" transform="rotate(-90 11 11)" stroke={color.pink} animatedProps={rest} />
        </>
      ) : (
        <Circle cx={11} cy={11} r={8.5} fill="none" strokeWidth={3} stroke={color.lime} />
      )}
    </Svg>
  );
}

function pillWidth(l: Live, hole: number): number {
  const base = l.phase === 'FINISHED' || l.phase === 'WRAP' ? 150 : isResting(l) ? 134 : l.phase === 'READY' ? 196 : Math.max(166, 2 * (l.compact.length * 8.6 + 16) + 22);
  return base + hole - 22;
}

/** The time where the status bar had it, following the phone's 12 or 24 hour setting like the bar does. */
function Clock({ y }: { y: number }) {
  const read = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '');
  const [time, setTime] = useState(read);
  useEffect(() => {
    const id = setInterval(() => setTime(read()), 1000);
    return () => clearInterval(id);
  }, []);
  return <Text allowFontScaling={false} style={{ position: 'absolute', left: 24, top: y - 10, lineHeight: 20, fontFamily: font.semibold, fontSize: 14, color: color.text }}>{time}</Text>;
}

/** Android's running workout around the camera hole, on every page: tap it to open, then less, more, go. Not on phones whose hole is off centre. */
export function LiveIsland() {
  const live = useLive();
  const path = usePathname();
  const [cutout, setCutout] = useState<ReturnType<NonNullable<typeof liveNative>['cutout']>>(null);
  const running = live !== null;
  useEffect(() => {
    if (running) setCutout(liveNative?.cutout() ?? null);
  }, [running]);
  const centred = cutout !== null && Math.abs(cutout.x - cutout.screen / 2) < 8 && cutout.width < 130;
  if (!live || !centred || HIDDEN_ON.includes(path)) return null;
  return <Island live={live} y={cutout.y} hole={Math.max(22, cutout.width + 8)} screen={cutout.screen} />;
}

function Island({ live, y, hole, screen }: { live: Live; y: number; hole: number; screen: number }) {
  const [open, setOpen] = useState(false);
  const cardWidth = Math.min(CARD.width, screen - 16);
  const resting = isResting(live);
  const time = useCountdown(resting ? live.restEndsAt : 0);

  const width = useSharedValue(hole);
  const height = useSharedValue(PILL);
  const shown = useSharedValue(0); // 0 the pill, 1 the card
  const wide = open ? cardWidth : pillWidth(live, hole);
  useEffect(() => {
    width.value = withSpring(wide, SPRING);
    height.value = withSpring(open ? CARD.height : PILL, SPRING);
    shown.value = withTiming(open ? 1 : 0, { duration: 220 });
  }, [wide, open]); // eslint-disable-line react-hooks/exhaustive-deps -- shared values never change

  // The rest as a fraction left, run by the animation thread, so the ring and the Skip button move smoothly.
  const left = useSharedValue(0);
  useEffect(() => {
    if (!resting) return;
    const ms = Math.max(0, live.restEndsAt - Date.now());
    left.value = Math.min(1, ms / Math.max(1, live.restTotalMs));
    // It is a clock, not decoration: it runs with Reduce Motion on too.
    left.value = withTiming(0, { duration: ms, easing: Easing.linear, reduceMotion: ReduceMotion.Never });
  }, [resting, live.restEndsAt, live.restTotalMs]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpen(false);
      return true;
    });
    return () => back.remove();
  }, [open]);

  const shell = useAnimatedStyle(() => ({ width: width.value, height: height.value, borderRadius: Math.min(CARD.radius, height.value / 2) }));
  const pill = useAnimatedStyle(() => ({ opacity: 1 - shown.value }));
  const card = useAnimatedStyle(() => ({ opacity: shown.value }));

  const goTo = () => {
    setOpen(false);
    if (live.phase === 'FINISHED') router.push({ pathname: '/done', params: { sessionId: live.sessionId } });
    else router.push({ pathname: '/workout', params: { sessionId: live.sessionId } });
  };
  const right = isSet(live) ? (live.phase === 'READY' ? 'Go' : live.compact) : `${live.minutes} min`;
  const compactText: TextStyle & { fontSize: number } = { fontFamily: font.bold, fontSize: 15, letterSpacing: -0.15, color: live.phase === 'READY' ? color.lime : color.text };

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {/* Android gives every touch in the status bar's strip to the bar, so while the island is there the bar steps aside. */}
      <StatusBar hidden style="light" animated />
      <Clock y={y} />
      {/* Kaizen's pages are as black as the island: dimming them, and a hairline round the card, give it an edge. */}
      <Animated.View pointerEvents={open ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.72)' }, card]}>
        {open ? <Pressable accessibilityRole="button" accessibilityLabel="Close the workout island" onPress={() => setOpen(false)} style={StyleSheet.absoluteFill} /> : null}
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', top: Math.max(0, y - PILL / 2), alignSelf: 'center', backgroundColor: '#000000', overflow: 'hidden' }, shell]}>
        <Animated.View pointerEvents={open ? 'none' : 'auto'} importantForAccessibility={open ? 'no-hide-descendants' : 'auto'} style={[StyleSheet.absoluteFill, pill]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Workout: ${live.title}, ${resting ? `${time} of rest left` : right}. Open`}
            onPress={() => setOpen(true)}
            hitSlop={{ top: 8, bottom: 10, left: 8, right: 8 }}
            style={{ height: PILL, flexDirection: 'row', alignItems: 'center', paddingLeft: 8, paddingRight: 14 }}
          >
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <Ring live={live} left={left} />
              {live.phase === 'READY' ? <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: font.semibold, fontSize: 13, color: color.text }}>Set {live.setNumber}</Text> : null}
            </View>
            <View style={{ width: hole }} />
            <View style={{ flex: 1, alignItems: 'flex-end' }}>
              {resting ? <Digits text={time} style={compactText} /> : <Text allowFontScaling={false} numberOfLines={1} style={compactText}>{right}</Text>}
            </View>
          </Pressable>
        </Animated.View>

        <Animated.View pointerEvents={open ? 'auto' : 'none'} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'} style={[{ position: 'absolute', top: 0, alignSelf: 'center', width: cardWidth, height: CARD.height }, card]}>
          <Card live={live} time={time} width={cardWidth} left={left} onOpen={goTo} />
        </Animated.View>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: CARD.radius, borderWidth: 1, borderColor: '#2B2B30' }, card]} />
      </Animated.View>
    </View>
  );
}

const shadow = { textShadowColor: 'rgba(0,0,0,0.75)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 1 } } as const;
const huge = { fontFamily: font.bold, fontSize: 52, lineHeight: 58, letterSpacing: -2.3, includeFontPadding: false, color: color.text, ...shadow } as const;

function Card({ live, time, width, left, onOpen }: { live: Live; time: string; width: number; left: SharedValue<number>; onOpen: () => void }) {
  const resting = isResting(live);
  const set = isSet(live);
  const steps = resting || set;
  const inner = width - 28;
  const goWidth = steps ? ((inner - 16) * 1.35) / 3.35 : inner;
  const [big, unit] = !set ? [String(live.minutes), 'min'] : live.bodyweight ? [String(live.reps), 'reps'] : [live.weight, live.unit];
  const press = (b: Press) => void pressLive(b, live);
  const label = resting ? 'Skip' : set ? 'Done' : live.phase === 'WRAP' ? 'Finish' : 'See summary';
  const photo = useMemo(() => <Backdrop exerciseId={live.exerciseId} width={width * 0.7} />, [live.exerciseId, width]);

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${live.title}. ${resting ? `${time} of rest left. ` : ''}${live.detail}. Open the ${live.phase === 'FINISHED' ? 'summary' : 'workout'}`} onPress={onOpen} style={StyleSheet.absoluteFill}>
        <View style={{ position: 'absolute', right: 0, top: 0, opacity: live.phase === 'FINISHED' ? 0.35 : 1 }}>{photo}</View>
        <View style={{ position: 'absolute', left: 20, right: 20, top: 30 }}>
          <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: font.semibold, fontSize: 15, lineHeight: 20, color: color.text, ...shadow }}>{live.title}</Text>
          <View style={{ marginTop: 1, height: 58, flexDirection: 'row', alignItems: 'baseline' }}>
            {resting ? (
              <Digits text={time} style={{ ...huge, letterSpacing: 0 }} />
            ) : (
              <>
                <Text allowFontScaling={false} style={huge}>{big}</Text>
                <Text allowFontScaling={false} style={{ fontFamily: font.semibold, fontSize: 20, marginLeft: 5, color: '#C9C9CF', ...shadow }}>{unit}</Text>
                {set && !live.bodyweight ? <Text allowFontScaling={false} style={[huge, { marginLeft: 10 }]}>× {live.reps}</Text> : null}
              </>
            )}
          </View>
          <Text allowFontScaling={false} numberOfLines={1} style={{ marginTop: 2, fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: live.lime ? color.lime : GREY, ...shadow }}>{live.detail}</Text>
        </View>
      </Pressable>
      <View style={{ position: 'absolute', left: 14, right: 14, bottom: 14, flexDirection: 'row', gap: 8 }}>
        {steps ? <Step label={resting ? '−15 s' : '−1 rep'} a11y={resting ? '15 seconds less rest' : 'One rep fewer'} onPress={() => press('LESS')} /> : null}
        {steps ? <Step label={resting ? '+15 s' : '+1 rep'} a11y={resting ? '15 seconds more rest' : 'One more rep'} onPress={() => press('MORE')} /> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={resting ? 'Skip the rest' : label} onPress={() => (live.phase === 'FINISHED' ? onOpen() : press('GO'))} style={({ pressed }) => ({ width: goWidth, height: 48, borderRadius: 24, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: resting ? GLASS : live.phase === 'READY' ? color.lime : color.text, transform: [{ scale: pressed ? 0.95 : 1 }] })}>
          <Text allowFontScaling={false} style={{ fontFamily: font.bold, fontSize: 15, color: resting ? color.text : '#000000' }}>{label}</Text>
          {resting ? <Fill label={label} width={goWidth} left={left} /> : null}
        </Pressable>
      </View>
    </>
  );
}

/** Pink over the button as the rest runs out, with its own black label, so the word changes colour exactly at the edge. */
function Fill({ label, width, left }: { label: string; width: number; left: SharedValue<number> }) {
  const clip = useAnimatedStyle(() => ({ width: (1 - left.value) * width }));
  return (
    <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, overflow: 'hidden', backgroundColor: color.pink }, clip]}>
      <View style={{ width, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <Text allowFontScaling={false} style={{ fontFamily: font.bold, fontSize: 15, color: '#000000' }}>{label}</Text>
      </View>
    </Animated.View>
  );
}

function Step({ label, a11y, onPress }: { label: string; a11y: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress} style={({ pressed }) => ({ flex: 1, height: 48, borderRadius: 24, backgroundColor: GLASS, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.95 : 1 }] })}>
      <Text allowFontScaling={false} style={{ fontFamily: font.semibold, fontSize: 15, color: color.text }}>{label}</Text>
    </Pressable>
  );
}

/** The exercise's photo, fading into the black on its left and bottom. */
function Backdrop({ exerciseId, width }: { exerciseId: string | null; width: number }) {
  return (
    <View style={{ width, height: CARD.height }}>
      <ExercisePicture exerciseId={exerciseId} iconSize={44} style={{ width, height: CARD.height, backgroundColor: '#000000' }} />
      <Svg width={width} height={CARD.height} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="side" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0.02" stopColor="#000" stopOpacity="1" />
            <Stop offset="0.62" stopColor="#000" stopOpacity="0" />
          </LinearGradient>
          <LinearGradient id="foot" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.38" stopColor="#000" stopOpacity="0" />
            <Stop offset="0.82" stopColor="#000" stopOpacity="1" />
          </LinearGradient>
        </Defs>
        <Rect width={width} height={CARD.height} fill="url(#side)" />
        <Rect width={width} height={CARD.height} fill="url(#foot)" />
      </Svg>
    </View>
  );
}
