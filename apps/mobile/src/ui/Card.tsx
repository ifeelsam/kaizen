import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { ReactNode } from 'react';
import { color, radius } from '../theme';

/** A surface-1 card. With onPress it is a selectable option, outlined in white when selected. */
export function Card({ children, onPress, selected, disabled, style }: { children: ReactNode; onPress?: () => void; selected?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const base: ViewStyle = { backgroundColor: color.surface1, borderRadius: radius.card, padding: 18, borderWidth: 2, borderColor: selected ? color.text : 'transparent', opacity: disabled ? 0.5 : 1 };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!selected, disabled: !!disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [base, { transform: [{ scale: pressed ? 0.98 : 1 }] }, style]}>
      {children}
    </Pressable>
  );
}
