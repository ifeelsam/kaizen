import { useEffect } from 'react';
import { View } from 'react-native';
import { color } from '../theme';
import { Button } from './Button';
import { Rise } from './Rise';
import { T } from './Text';

/** A message with Undo. It hides itself after 8 seconds. */
export function Toast({ message, onUndo, onHide }: { message: string; onUndo: () => void; onHide: () => void }) {
  useEffect(() => {
    const id = setTimeout(onHide, 8000);
    return () => clearTimeout(id);
  }, [message, onHide]);
  return (
    <Rise>
      <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, paddingLeft: 16, paddingRight: 6, borderRadius: 22, backgroundColor: color.surface2 }}>
        <T v="body" style={{ flex: 1, color: color.text, fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 13, lineHeight: 18 }}>{message}</T>
        <Button label="Undo" onPress={onUndo} style={{ height: 40, paddingHorizontal: 16 }} />
      </View>
    </Rise>
  );
}
