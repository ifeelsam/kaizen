import { useEffect, useState, type ReactNode } from 'react';
import { BackHandler, Image, Keyboard, Pressable, Text, useWindowDimensions, View, type PressableProps, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { FormScroll, KeyboardFrame } from '../ui/Keyboard';
import { Mark } from '../ui/Mark';

// The look of onboarding: DM Sans, a slightly brighter lime and softer blacks than the tabs (see design/README.md).
export const C = {
  green: '#D2FF43', blue: '#82CFFF', rose: '#FF8098', grey: '#AAA9AE', text: '#FAFAFA',
  bg: '#0B0B0C', card: '#1B1B1E', edge: '#303033', ink: '#0A0B08', error: '#FF9B9B',
};

const ICONS = {
  back: 'M20 12H4m7-7-7 7 7 7',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  next: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M18 6 6 18',
  tick: 'M5 12l5 5L20 7',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  food: 'M4 3v6a3 3 0 0 0 6 0V3M7 3v18M20 3q-6 2-5 11h5M20 3v18',
  bell: 'M5 10a7 7 0 1 1 14 0q0 5 2 7H3q2-2 2-7M10 20q2 2 4 0',
  timer: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
  gym: 'M6 5v14m-3-11v8m15-11v14m3-11v8M6 12h12',
  calendar: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 14h2m4 0h2m-8 3h2',
  edit: 'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',
  target: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M18 12a6 6 0 1 1-12 0 6 6 0 1 1 12 0M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  health: 'M12 21 3 12C-3 3 8-1 12 6c4-7 15-3 9 6ZM3 12h5l2-4 4 8 2-4h5',
  server: 'M3 4h18v6H3zM3 14h18v6H3zM7 7h1M7 17h1',
  paste: 'M9 4H6v17h12V4h-3M9 2.5h6v4H9zM9 12h6M9 16h4',
  link: 'M10 14a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M14 10a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2c0-7 16-7 16 0v2',
  eye: 'M2 12Q12-3 22 12 12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  eyeOff: 'M2 12Q12-3 22 12 12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M4 20 20 4',
  sync: 'M4 11a8 8 0 0 1 14-5l2 2M20 3v5h-5M20 13a8 8 0 0 1-14 5l-2-2M4 21v-5h5',
  phone: 'M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2M11 18h2',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.1',
  alert: 'M12 3 2 21h20ZM12 10v4m0 3v.1',
  scale: 'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2M7 8q5-4 10 0l-2 4H9zM12 12l2-4',
  up: 'M12 20V4m-7 7 7-7 7 7',
} as const;
export type IconName = keyof typeof ICONS;

export const Icon = ({ name, size = 21, color = C.text, width = 1.85 }: { name: IconName; size?: number; color?: string; width?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
    <Path d={ICONS[name]} />
  </Svg>
);

export const Logo = ({ size = 25 }: { size?: number }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
    <Mark size={size * 1.28} />
    <Tx bold size={size} ls={-1.1}>Kaizen</Tx>
  </View>
);

/** Text with the size, line height (a multiple of the size) and letter spacing of the design. */
export function Tx({ size = 15, lh = 1.38, ls = -0.25, bold, color = C.text, style, ...rest }: TextProps & { size?: number; lh?: number; ls?: number; bold?: boolean; color?: string }) {
  return <Text {...rest} style={[{ fontFamily: bold ? 'DMSans_700Bold' : 'DMSans_400Regular', fontSize: size, lineHeight: size * lh, letterSpacing: ls, color, includeFontPadding: false }, style]} />;
}
/** A one-line heading set tighter than its letters are tall. Android cuts tails like "g" off at the line, so the line stays tall and the margins take the difference back. */
export function Title({ size, lh = 1.14, ls = -0.95, style, ...rest }: Parameters<typeof Tx>[0] & { size: number }) {
  const room = Math.max(0, 1.34 - lh) * size;
  return <Tx bold accessibilityRole="header" size={size} lh={lh + room / size} ls={ls} style={[{ marginVertical: -room / 2 }, style]} {...rest} />;
}
export const Small = ({ style, ...rest }: Parameters<typeof Tx>[0]) => <Tx size={13} ls={-0.15} color={C.grey} style={[{ marginTop: 3 }, style]} {...rest} />;

/** Sizes that follow the height and width of the phone, with the design's steps for shorter and narrower ones. */
export function useSizes() {
  const { width: w, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // The design leaves 35 for the status bar and 24 for the gesture bar; a phone that takes more has that much less to fill.
  const h = height - Math.max(0, insets.top - 35) - Math.max(0, insets.bottom - 24);
  const vh = h / 100;
  const short = h < 842;
  const pick = (full: number, compact: number) => (short ? compact : full);
  return {
    w, h, vh, pad: w < 370 ? 16 : 23, narrow: w < 370, short, tiny: h < 710,
    nav: pick(63, 56),
    h1: Math.min(40, Math.max(31, w * 0.0905)), h1Top: pick(1.35 * vh, vh), headGap: pick(2.65 * vh, 2.1 * vh),
    goal: short ? Math.max(h < 710 ? 104 : 0, 15 * vh) : Math.min(146, Math.max(100, 15.65 * vh)),
    tile: Math.min(151, Math.max(h < 780 ? 0 : 120, (h < 780 ? 16.5 : 15.8) * vh)),
    stack: pick(10, 8), label: pick(2.55 * vh, 2 * vh), labelGap: pick(10, 9), line: pick(11, 9), spacer: pick(2.9 * vh, 2 * vh),
    cellV: pick(16, 12), cellH: pick(16, 14), optionV: pick(12, 9), optionH: pick(16, 14),
    cta: h < 710 ? 51 : 58,
  };
}

/** A button that gives a little when pressed. */
export function Tap({ style, disabled, children, ...rest }: Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} {...rest} style={({ pressed }) => [style, disabled ? { opacity: 0.38 } : null, pressed ? { transform: [{ scale: 0.979 }] } : null]}>
      {children}
    </Pressable>
  );
}

export const Round = ({ icon, label, onPress, style }: { icon: IconName; label: string; onPress: () => void; style?: ViewStyle }) => (
  <Tap accessibilityLabel={label} onPress={onPress} hitSlop={6} style={[{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#202022', alignItems: 'center', justifyContent: 'center' }, style]}>
    <Icon name={icon} />
  </Tap>
);

export function Cta({ label, icon, onPress, disabled, style }: { label: string; icon?: IconName; onPress: () => void; disabled?: boolean; style?: ViewStyle }) {
  const s = useSizes();
  return (
    <Tap onPress={onPress} disabled={disabled} style={[{ minHeight: s.cta, borderRadius: 18, backgroundColor: C.green, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 }, style]}>
      <Tx bold size={17} ls={-0.4} color={C.ink}>{label}</Tx>
      {icon ? <Icon name={icon} color={C.ink} width={2.15} /> : null}
    </Tap>
  );
}

export const Link = ({ label, onPress }: { label: string; onPress: () => void }) => {
  const s = useSizes();
  return (
    <Tap onPress={onPress} hitSlop={8} style={{ minHeight: s.h < 815 ? 32 : 30, justifyContent: 'center' }}>
      <Tx bold size={14} ls={-0.4} color={C.green}>{label}</Tx>
    </Tap>
  );
};

export const Head = ({ title, sub, gap }: { title: string; sub: string; gap?: number }) => {
  const s = useSizes();
  return (
    <View style={{ marginTop: s.h1Top, marginBottom: gap ?? s.headGap }}>
      <Title size={s.h1} lh={1.07} ls={-1.9}>{title}<Text style={{ color: C.green }}>.</Text></Title>
      <Tx lh={1.46} ls={-0.2} color={C.grey} style={{ marginTop: 10 }}>{sub}</Tx>
    </View>
  );
};

export const Label = ({ title, top, children }: { title: string; top?: number; children?: ReactNode }) => {
  const s = useSizes();
  return (
    <View style={{ marginTop: top ?? s.label, marginBottom: s.h < 815 && top !== undefined ? 6 : s.labelGap, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Tx bold size={s.narrow ? 15 : 16} ls={-0.4}>{title}</Tx>
      {children}
    </View>
  );
};

export const Check = ({ on, size = 21 }: { on: boolean; size?: number }) => (
  <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: on ? C.green : '#76767A', backgroundColor: on ? C.green : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
    {on ? <Icon name="tick" size={14} color={C.bg} width={3} /> : null}
  </View>
);

export const Toggle = ({ on }: { on: boolean }) => (
  <View style={{ width: 46, height: 27, borderRadius: 20, padding: 3, backgroundColor: on ? C.green : '#47474B', flexDirection: 'row', justifyContent: on ? 'flex-end' : 'flex-start' }}>
    <View style={{ width: 21, height: 21, borderRadius: 11, backgroundColor: on ? '#0D0F08' : '#FFFFFF' }} />
  </View>
);

export function SwitchCell({ icon, title, sub, on, onPress, compact, style }: { icon: IconName; title: string; sub: string; on: boolean; onPress: () => void; compact?: boolean; style?: ViewStyle }) {
  const s = useSizes();
  return (
    <Tap accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={`${title}. ${sub}`} onPress={onPress} style={[{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: compact ? 64 : 68, paddingVertical: compact ? 12 : s.cellV, paddingHorizontal: s.cellH, borderRadius: 19, backgroundColor: C.card }, style]}>
      <Icon name={icon} size={22} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Tx bold size={16}>{title}</Tx>
        <Small>{sub}</Small>
      </View>
      <Toggle on={on} />
    </Tap>
  );
}

/** A row to pick one of several: name, a line about it, and a round check. */
export function Option({ title, tag, sub, on, onPress, left, sheet }: { title: string; tag?: string; sub?: string; on: boolean; onPress: () => void; left?: ReactNode; sheet?: boolean }) {
  const s = useSizes();
  return (
    <Tap accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={[title, tag, sub].filter(Boolean).join('. ')} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: s.h < 710 ? 49 : s.h < 780 ? 54 : 64, paddingVertical: s.optionV, paddingHorizontal: s.optionH, borderRadius: 15, borderWidth: on ? 1.5 : 1, borderColor: on ? C.green : 'transparent', backgroundColor: on ? '#1B2111' : sheet ? '#242427' : '#1A1A1D' }}>
      {left}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Tx bold size={16}>{title}{tag ? ' ' : null}{tag ? <Tx bold size={12} color={C.green}>{tag}</Tx> : null}</Tx>
        {sub && (sheet || !s.tiny) ? <Small>{sub}</Small> : null}
      </View>
      <Check on={on} />
    </Tap>
  );
}

export function Tabs<V extends number>({ label, value, options, show = String, onChange }: { label: string; value: V; options: readonly V[]; show?: (v: V) => string; onChange: (v: V) => void }) {
  const s = useSizes();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', gap: 4, backgroundColor: '#1B1B1F', padding: 5, borderRadius: 15 }}>
      {options.map((v) => {
        const on = v === value;
        return (
          <Tap key={v} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${label}: ${show(v)}`} onPress={() => onChange(v)} style={{ flex: 1, minHeight: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: on ? '#667343' : 'transparent', backgroundColor: on ? '#343929' : 'transparent' }}>
            <Tx bold size={s.narrow ? 13 : 15} color={on ? C.green : '#CACACD'}>{show(v)}</Tx>
          </Tap>
        );
      })}
    </View>
  );
}

/** A row with a name on the left and something on the right, with a line above every one but the first. */
export const Pair = ({ first, height = 54, children, ...rest }: { first?: boolean; height?: number; children: ReactNode } & Omit<PressableProps, 'style' | 'children'>) => {
  const style: ViewStyle = { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: height, borderTopWidth: first ? 0 : 1, borderColor: C.edge };
  return rest.onPress ? <Tap {...rest} style={style}>{children}</Tap> : <View style={style}>{children}</View>;
};

/** A panel that slides up over the screen, with an optional button that stays in view under the scrolling part. Tap outside, ✕ or the back button closes it; swiping its content scrolls. */
export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const s = useSizes();
  const insets = useSafeAreaInsets();
  const bottom = Math.max(28, insets.bottom + 4);
  const [enter] = useState(() => SlideInDown.duration(280).easing(Easing.out(Easing.cubic)));
  useEffect(() => Keyboard.dismiss(), []); // a sheet that opens under an open keyboard stays hidden behind it
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);
  return (
    <View accessibilityViewIsModal style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5 }}>
      <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(160)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000000AA' }}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1 }} />
      </Animated.View>
      <KeyboardFrame transparent>
        <Animated.View entering={enter} exiting={SlideOutDown.duration(200)} style={{ marginTop: 'auto', maxHeight: '94%', backgroundColor: '#171719', borderTopLeftRadius: 27, borderTopRightRadius: 27, borderTopWidth: 1, borderColor: '#49494A' }}>
          <FormScroll style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingTop: 9, paddingHorizontal: s.pad, paddingBottom: footer ? 0 : bottom }} bounces={false}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, marginBottom: 12, gap: 10 }}>
              <Title size={25} style={{ flex: 1 }}>{title}</Title>
              <Round icon="close" label="Close" onPress={onClose} />
            </View>
            {children}
          </FormScroll>
          {footer ? <View style={{ paddingHorizontal: s.pad, paddingBottom: bottom }}>{footer}</View> : null}
        </Animated.View>
      </KeyboardFrame>
    </View>
  );
}
export const SheetText = ({ children }: { children: ReactNode }) => <Tx size={14} lh={1.46} ls={-0.2} color={C.grey} style={{ marginBottom: 16 } as TextStyle}>{children}</Tx>;

/** The bottom of every screen: content scrolls under its soft top edge. */
export function Foot({ children }: { children: ReactNode }) {
  const s = useSizes();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: s.short ? 7 : 12, paddingHorizontal: s.pad, paddingBottom: Math.max(insets.bottom, 15) + 9, gap: 6, experimental_backgroundImage: 'linear-gradient(rgba(11,11,12,0) 0px, rgb(11,11,12) 10px)' }}>
      {children}
    </View>
  );
}

const fill: ViewStyle = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 };

/** A photo that fades into the card on its left: `fade` is a gradient of the card's own colour over it. */
export const CardPhoto = ({ image, fade }: { image: number; fade: string }) => (
  <>
    <View style={fill}><Image source={image} accessible={false} fadeDuration={0} resizeMode="stretch" style={{ width: '100%', height: '100%' }} /></View>
    <View style={{ ...fill, experimental_backgroundImage: fade }} />
  </>
);
