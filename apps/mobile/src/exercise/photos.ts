import barbellSquat from '../../assets/exercises/barbell-squat.jpg';
import benchPress from '../../assets/exercises/bench-press.jpg';
import benchPressAlt1 from '../../assets/exercises/bench-press-alt-1.jpg';
import benchPressAlt2 from '../../assets/exercises/bench-press-alt-2.jpg';
import dumbbellBicepCurl from '../../assets/exercises/dumbbell-bicep-curl.jpg';
import dumbbellShoulderPress from '../../assets/exercises/dumbbell-shoulder-press.jpg';
import dumbbellShoulderPressAlt1 from '../../assets/exercises/dumbbell-shoulder-press-alt-1.jpg';
import dumbbellShoulderPressAlt2 from '../../assets/exercises/dumbbell-shoulder-press-alt-2.jpg';
import latPulldown from '../../assets/exercises/lat-pulldown.jpg';
import latPulldownAlt1 from '../../assets/exercises/lat-pulldown-alt-1.jpg';
import latPulldownAlt2 from '../../assets/exercises/lat-pulldown-alt-2.jpg';
import latPulldownAlt3 from '../../assets/exercises/lat-pulldown-alt-3.jpg';
import legExtension from '../../assets/exercises/leg-extension.jpg';
import romanianDeadlift from '../../assets/exercises/romanian-deadlift.jpg';
import seatedCableRow from '../../assets/exercises/seated-cable-row.jpg';
import standingCalfRaise from '../../assets/exercises/standing-calf-raise.jpg';
import tricepsPushdown from '../../assets/exercises/triceps-pushdown.jpg';
import { EXERCISE_PHOTOS } from './photoSets';

/** Every photo bundled with the app, by file name. Metro needs each import written out, so this list is explicit. */
export const PHOTO_FILES = {
  'barbell-squat': barbellSquat,
  'bench-press': benchPress,
  'bench-press-alt-1': benchPressAlt1,
  'bench-press-alt-2': benchPressAlt2,
  'dumbbell-bicep-curl': dumbbellBicepCurl,
  'dumbbell-shoulder-press': dumbbellShoulderPress,
  'dumbbell-shoulder-press-alt-1': dumbbellShoulderPressAlt1,
  'dumbbell-shoulder-press-alt-2': dumbbellShoulderPressAlt2,
  'lat-pulldown': latPulldown,
  'lat-pulldown-alt-1': latPulldownAlt1,
  'lat-pulldown-alt-2': latPulldownAlt2,
  'lat-pulldown-alt-3': latPulldownAlt3,
  'leg-extension': legExtension,
  'romanian-deadlift': romanianDeadlift,
  'seated-cable-row': seatedCableRow,
  'standing-calf-raise': standingCalfRaise,
  'triceps-pushdown': tricepsPushdown,
} as const;

/** How many photos the app can show for an exercise: the design's if it has any, otherwise the library's. */
export const pictureCount = (exerciseId: string | null | undefined, libraryImages: string[]): number => photosFor(exerciseId).length || libraryImages.length;

/** The photos of an exercise, main one first. Empty for an exercise the design has no photo for yet. */
export function photosFor(exerciseId: string | null | undefined): number[] {
  const names = exerciseId ? EXERCISE_PHOTOS[exerciseId] : undefined;
  return (names ?? []).map((n) => PHOTO_FILES[n as keyof typeof PHOTO_FILES]).filter((p) => p !== undefined);
}
