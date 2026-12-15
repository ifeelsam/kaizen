/**
 * Which of the design's exercise photos show which exercise, by the exercise's id in the library (`@fitness/data`).
 * The first name in a list is the main photo; the rest are alternates. The names are the files in `assets/exercises/`.
 * To add a photo: put the .jpg in that folder, add it to `photos.ts` and to the exercise's list here (a test checks they agree).
 */
export const EXERCISE_PHOTOS: Record<string, string[]> = {
  'Wide-Grip_Lat_Pulldown': ['lat-pulldown', 'lat-pulldown-alt-1', 'lat-pulldown-alt-2', 'lat-pulldown-alt-3'],
  'Barbell_Bench_Press_-_Medium_Grip': ['bench-press', 'bench-press-alt-1', 'bench-press-alt-2'],
  Dumbbell_Shoulder_Press: ['dumbbell-shoulder-press', 'dumbbell-shoulder-press-alt-1', 'dumbbell-shoulder-press-alt-2'],
  Barbell_Squat: ['barbell-squat'],
  Dumbbell_Bicep_Curl: ['dumbbell-bicep-curl'],
  Triceps_Pushdown: ['triceps-pushdown'],
  Seated_Cable_Rows: ['seated-cable-row'],
  Romanian_Deadlift: ['romanian-deadlift'],
  Leg_Extensions: ['leg-extension'],
  Standing_Calf_Raises: ['standing-calf-raise'],
};
