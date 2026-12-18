import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { color, radius } from '../theme';
import { T } from './Text';

/** Primary is a white pill with black text; secondary is a surface-2 pill. Scales down while pressed. */
export function Button({ label, onPress, kind = 'primary', disabled, style }: { label: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'danger'; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const primary = kind === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        { height: 54, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, backgroundColor: primary ? '#FFFFFF' : color.surface2, opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] },
        style,
      ]}
    >
      <T v="strong" style={{ color: primary ? '#000000' : kind === 'danger' ? color.danger : color.text }}>{label}</T>
    </Pressable>
  );
}
