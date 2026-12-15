import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color } from '../theme';

/** A black strip behind the status bar, so scrolling content does not run underneath the clock and battery icons. */
export function StatusBarShield() {
  const { top } = useSafeAreaInsets();
  return <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: top, backgroundColor: color.bg, zIndex: 20 }} />;
}
