import { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { color, font, radius } from '../theme';
import { clampTo, parseNumber, stepValue } from './number';
import { useScrollIntoViewOnFocus } from './Keyboard';
import { T } from './Text';
import { Glyph } from './Glyphs';

/** A number you can type or step with − and +. Typing is clamped to the range when you leave the field. */
export function NumberField({ label, value, onChange, min, max, step = 1, decimals = 0, unit }: { label: string; value: number; onChange: (n: number) => void; min: number; max: number; step?: number; decimals?: number; unit?: string }) {
  const [text, setText] = useState(String(value));
  const focus = useScrollIntoViewOnFocus();
  useEffect(() => setText(String(value)), [value]);

  const commit = () => {
    const n = parseNumber(text);
    if (n === null) return setText(String(value)); // empty or junk: put the old number back
    const next = Number(clampTo(n, min, max).toFixed(decimals));
    setText(String(next));
    onChange(next);
  };
  const bump = (dir: 1 | -1) => onChange(stepValue(value, dir, step, min, max, decimals));

  const btn = (sign: '−' | '+', dir: 1 | -1) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${sign === '−' ? 'Decrease' : 'Increase'} ${label}`} onPress={() => bump(dir)} style={({ pressed }) => ({ width: 44, height: 44, borderRadius: radius.pill, backgroundColor: color.surface2, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.94 : 1 }] })}>
      <Glyph name={sign === '−' ? 'minus' : 'plus'} size={20} />
    </Pressable>
  );

  return (
    <View style={{ gap: 6 }}>
      <T v="label">{label}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {btn('−', -1)}
        <View style={{ flex: 1, height: 44, borderRadius: radius.pill, backgroundColor: color.surface2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
          <TextInput
            ref={focus.ref}
            onFocus={focus.onFocus}
            accessibilityLabel={label}
            value={text}
            onChangeText={setText}
            onBlur={commit}
            onSubmitEditing={commit}
            keyboardType="decimal-pad"
            selectTextOnFocus
            style={{ minWidth: 56, textAlign: 'right', color: color.text, fontFamily: font.extrabold, fontSize: 20, fontVariant: ['tabular-nums'], padding: 0 }}
          />
          {unit ? <T v="muted">{unit}</T> : null}
        </View>
        {btn('+', 1)}
      </View>
    </View>
  );
}
