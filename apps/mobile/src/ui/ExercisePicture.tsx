import { Image, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useExercisePicture } from '../exercise/useExercisePicture';
import { useAppState } from '../state';
import { color } from '../theme';

/** An exercise's picture in a rounded box. Until the picture is on the phone (first view, or no signal) it shows the dumbbell icon. */
export function ExercisePicture({ exerciseId, index = 0, style, iconSize = 26 }: { exerciseId: string | null | undefined; index?: number; style?: StyleProp<ViewStyle>; iconSize?: number }) {
  const { app } = useAppState();
  const uri = useExercisePicture(app.db, exerciseId, index);
  return (
    <View style={[{ backgroundColor: color.surface2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, style]}>
      {uri ? (
        <Image source={{ uri }} resizeMode="cover" accessibilityIgnoresInvertColors style={{ position: 'absolute', width: '100%', height: '100%' }} />
      ) : (
        <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="#636366" strokeWidth={2.2} strokeLinecap="round">
          <Path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" />
        </Svg>
      )}
    </View>
  );
}
