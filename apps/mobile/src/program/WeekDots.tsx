import { View } from 'react-native';
import { DOW } from '../train/format';
import { color, font } from '../theme';
import { T } from '../ui/Text';

/** Which weekdays a program trains, as seven letters. `strong` is for the program in use. */
export function WeekDots({ weekdays, strong }: { weekdays: (number | null)[]; strong?: boolean }) {
  return (
    <View accessible accessibilityLabel={`Trains on ${DOW.filter((_, i) => weekdays.includes(i)).join(', ') || 'no set days'}`} style={{ flexDirection: 'row', gap: 6 }}>
      {DOW.map((d, i) => {
        const on = weekdays.includes(i);
        return (
          <View key={d} style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? (strong ? color.pink : color.pinkTrack) : 'transparent', borderWidth: on ? 0 : 1, borderColor: color.surface2 }}>
            <T v="label" style={{ fontFamily: on ? font.extrabold : font.medium, color: on ? (strong ? '#000000' : color.pink) : '#636366' }}>{d[0]}</T>
          </View>
        );
      })}
    </View>
  );
}
