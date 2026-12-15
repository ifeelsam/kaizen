import { Pressable, View } from 'react-native';
import { color, font } from '../theme';
import { T } from './Text';

/** A small pill with two or three options; the chosen one is white with black text. */
export function Segmented<V extends string>({ label, options, value, onChange }: { label: string; options: { value: V; label: string }[]; value: V; onChange: (v: V) => void }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', padding: 3, borderRadius: 22, backgroundColor: color.surface2 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => onChange(o.value)} style={{ minWidth: 52, paddingHorizontal: 14, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? color.text : 'transparent' }}>
            <T v="strong" style={{ fontSize: 14, fontFamily: font.bold, color: on ? '#000000' : color.muted2 }}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}
