import { Pressable } from 'react-native';
import { color, radius } from '../theme';
import { T } from './Text';

export function Chip({ label, selected, onPress, disabled }: { label: string; selected?: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({ height: 40, paddingHorizontal: 16, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? color.text : color.surface2, opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] })}
    >
      <T v="strong" style={{ fontSize: 14, color: selected ? '#000000' : color.text }}>{label}</T>
    </Pressable>
  );
}
