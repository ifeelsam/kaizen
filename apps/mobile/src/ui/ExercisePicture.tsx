import { Image, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { photosFor } from '../exercise/photos';
import { useExercisePicture } from '../exercise/useExercisePicture';
import { useAppState } from '../state';
import { color } from '../theme';

/**
 * An exercise's photo in a rounded box. The design's own photo when it has one (they ship inside the app); otherwise the
 * exercise library's photo, fetched the first time it is shown and then kept on the phone, under a dark veil so a bright
 * stock photo sits comfortably in a black screen. Until a photo is here, or if there is none, a dumbbell icon on a tile.
 */
export function ExercisePicture({ exerciseId, index = 0, style, iconSize = 26 }: { exerciseId: string | null | undefined; index?: number; style?: StyleProp<ViewStyle>; iconSize?: number }) {
  const { app } = useAppState();
  const designed = photosFor(exerciseId);
  const photo = designed.length > 0 ? designed[index % designed.length] : undefined;
  // Only ask for the library's photo when the design has none.
  const libraryUri = useExercisePicture(app.db, photo === undefined ? exerciseId : null, index);
  const source = photo !== undefined ? photo : libraryUri ? { uri: libraryUri } : null;
  return (
    <View style={[{ backgroundColor: color.surface2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, style]}>
      {source ? (
        <>
          <Image source={source} resizeMode="cover" accessibilityIgnoresInvertColors style={{ position: 'absolute', width: '100%', height: '100%' }} />
          {photo === undefined ? <View pointerEvents="none" style={{ position: 'absolute', width: '100%', height: '100%', backgroundColor: 'rgba(0,0,0,0.4)' }} /> : null}
        </>
      ) : (
        <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="#636366" strokeWidth={2.2} strokeLinecap="round">
          <Path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" />
        </Svg>
      )}
    </View>
  );
}
