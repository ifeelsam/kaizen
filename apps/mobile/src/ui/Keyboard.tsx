import { createContext, useCallback, useContext, useMemo, useRef, type ComponentProps, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { KeyboardAvoidingView, ScrollView, TextInput } from 'react-native';
import { color } from '../theme';

/**
 * Lifts a screen above the on-screen keyboard. The app draws edge to edge, where Android no longer resizes the window for
 * the keyboard, so every screen with text fields needs this (on both Android and iPhone, hence `padding` on both).
 */
export function KeyboardFrame({ children, transparent }: { children: ReactNode; transparent?: boolean }) {
  return (
    <KeyboardAvoidingView behavior="padding" pointerEvents={transparent ? 'box-none' : 'auto'} style={{ flex: 1, backgroundColor: transparent ? 'transparent' : color.bg }}>
      {children}
    </KeyboardAvoidingView>
  );
}

type ScrollInstance = ComponentRef<typeof ScrollView>;
type InputInstance = ComponentRef<typeof TextInput>;
interface ScrollHandle {
  ref: RefObject<ScrollInstance | null>;
  y: RefObject<number>;
}
const ScrollContext = createContext<ScrollHandle | null>(null);

/** A ScrollView whose text fields scroll themselves into view when tapped (see `useScrollIntoViewOnFocus`). */
export function FormScroll({ onScroll, ...props }: ComponentProps<typeof ScrollView>) {
  const ref = useRef<ScrollInstance>(null);
  const y = useRef(0);
  const handle = useMemo(() => ({ ref, y }), []);
  return (
    <ScrollContext.Provider value={handle}>
      <ScrollView
        ref={ref}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={(e) => {
          y.current = e.nativeEvent.contentOffset.y;
          onScroll?.(e);
        }}
        {...props}
      />
    </ScrollContext.Provider>
  );
}

const KEYBOARD_ANIMATION_MS = 300; // wait for the keyboard to finish opening, or the field is measured against the old size
const ROOM = 140; // where a field that had to move lands, measured from the top of the visible area
const MARGIN = 32; // a field closer than this to the keyboard or the top edge counts as hidden

/**
 * For a TextInput inside a FormScroll: attach `ref` and `onFocus`. Once the keyboard is up, a field that is hidden or
 * touching its edge is scrolled into the open area. Measured on screen, so it does not depend on how the screen is laid out.
 */
export function useScrollIntoViewOnFocus() {
  const scroll = useContext(ScrollContext);
  const input = useRef<InputInstance>(null);
  const onFocus = useCallback(() => {
    setTimeout(() => {
      const sv = scroll?.ref.current;
      const field = input.current;
      if (!sv || !field) return;
      field.measureInWindow((_fx, fy, _fw, fh) => {
        sv.measureInWindow((_sx, sy, _sw, sh) => {
          const top = fy - sy; // the field's position inside the visible area
          const hidden = top < MARGIN || top + fh > sh - MARGIN;
          if (hidden) sv.scrollTo({ y: Math.max(0, (scroll?.y.current ?? 0) + top - ROOM), animated: true });
        });
      });
    }, KEYBOARD_ANIMATION_MS);
  }, [scroll]);
  return { ref: input, onFocus };
}
