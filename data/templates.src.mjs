// Source for templates.json. Edit here, then `pnpm --filter @fitness/data build`.
// A move names the exercise to use per equipment; days list moves with sets and a rep range.

const m = (name, gym, dumbbells, bodyweight) => ({ name, gym, dumbbells, bodyweight });

export const moves = {
  hpush: m('Horizontal push', 'Barbell_Bench_Press_-_Medium_Grip', 'Dumbbell_Bench_Press', 'Pushups'),
  ipush: m('Incline push', 'Incline_Dumbbell_Press', 'Incline_Dumbbell_Press', 'Decline_Push-Up'),
  vpush: m('Overhead push', 'Barbell_Shoulder_Press', 'Dumbbell_Shoulder_Press', 'Push-Ups_With_Feet_Elevated'),
  lateral: m('Side delts', 'Side_Lateral_Raise', 'Side_Lateral_Raise', null),
  triceps: m('Triceps', 'Triceps_Pushdown', 'Standing_Dumbbell_Triceps_Extension', 'Push-Ups_-_Close_Triceps_Position'),
  chestfly: m('Chest fly', 'Cable_Crossover', 'Dumbbell_Flyes', null),
  squat: m('Squat', 'Barbell_Squat', 'Goblet_Squat', 'Bodyweight_Squat'),
  hinge: m('Hip hinge', 'Romanian_Deadlift', 'Stiff-Legged_Dumbbell_Deadlift', 'Hyperextensions_With_No_Hyperextension_Bench'),
  legpress: m('Quad compound', 'Leg_Press', 'Split_Squat_with_Dumbbells', 'Split_Squats'),
  lunge: m('Lunge', 'Dumbbell_Lunges', 'Dumbbell_Lunges', 'Bodyweight_Walking_Lunge'),
  legcurl: m('Hamstring curl', 'Lying_Leg_Curls', null, null),
  legext: m('Quad isolation', 'Leg_Extensions', 'Dumbbell_Step_Ups', 'Step-up_with_Knee_Raise'),
  glute: m('Glutes', 'Barbell_Hip_Thrust', 'Single_Leg_Glute_Bridge', 'Butt_Lift_Bridge'),
  calf: m('Calves', 'Standing_Calf_Raises', 'Standing_Dumbbell_Calf_Raise', null),
  hrow: m('Horizontal pull', 'Seated_Cable_Rows', 'One-Arm_Dumbbell_Row', 'Inverted_Row'),
  vpull: m('Vertical pull', 'Wide-Grip_Lat_Pulldown', 'Bent-Arm_Dumbbell_Pullover', 'Pullups'),
  reardelt: m('Rear delts', 'Face_Pull', 'Reverse_Flyes', null),
  biceps: m('Biceps', 'Barbell_Curl', 'Dumbbell_Bicep_Curl', 'Chin-Up'),
  core: m('Core', 'Cable_Crunch', 'Crunches', 'Plank'),
  core2: m('Core, lower', 'Hanging_Leg_Raise', 'Reverse_Crunch', 'Mountain_Climbers'),
};

// [move, sets, repMin, repMax, stepKg?]. Compounds first. Lower body and hinges step by 5 kg.
const s = (move, sets, repMin, repMax, stepKg = 2.5) => ({ move, sets, repMin, repMax, stepKg });

const defs = {
  fbA: [s('squat', 3, 6, 10, 5), s('hpush', 3, 6, 10), s('hrow', 3, 8, 12), s('lateral', 2, 12, 15), s('core', 2, 10, 15)],
  fbB: [s('hinge', 3, 6, 10, 5), s('vpush', 3, 8, 12), s('vpull', 3, 8, 12), s('lunge', 2, 10, 12), s('triceps', 2, 10, 15)],
  fbC: [s('legpress', 3, 8, 12, 5), s('ipush', 3, 8, 12), s('hrow', 3, 8, 12), s('glute', 3, 8, 12, 5), s('biceps', 2, 10, 15)],
  upperA: [s('hpush', 3, 6, 10), s('hrow', 3, 6, 10), s('vpush', 3, 8, 12), s('vpull', 3, 8, 12), s('triceps', 2, 10, 15), s('biceps', 2, 10, 15)],
  upperB: [s('ipush', 3, 8, 12), s('vpull', 3, 8, 12), s('lateral', 3, 12, 15), s('reardelt', 3, 12, 15), s('triceps', 3, 10, 15), s('biceps', 3, 10, 15)],
  upperC: [s('hpush', 3, 10, 15), s('hrow', 3, 10, 15), s('vpush', 3, 10, 15), s('vpull', 3, 10, 15), s('lateral', 2, 15, 20), s('biceps', 2, 12, 15)],
  lowerA: [s('squat', 3, 6, 10, 5), s('hinge', 3, 8, 10, 5), s('legpress', 3, 10, 12, 5), s('legcurl', 3, 10, 15), s('calf', 3, 10, 15), s('core', 2, 10, 15)],
  lowerB: [s('hinge', 3, 6, 10, 5), s('lunge', 3, 8, 12), s('glute', 3, 8, 12, 5), s('legext', 3, 10, 15), s('calf', 3, 12, 20), s('core2', 2, 10, 15)],
  lowerC: [s('squat', 3, 10, 15), s('glute', 3, 10, 15), s('legcurl', 3, 12, 15), s('legext', 3, 12, 15), s('calf', 3, 12, 20)],
  push: [s('hpush', 3, 6, 10), s('vpush', 3, 8, 12), s('ipush', 3, 8, 12), s('lateral', 3, 12, 15), s('triceps', 3, 10, 15), s('chestfly', 2, 10, 15)],
  pull: [s('vpull', 3, 6, 10), s('hrow', 3, 8, 12), s('reardelt', 3, 12, 15), s('biceps', 3, 8, 12), s('core2', 2, 10, 15)],
};

// [key, display name] pairs. Same key twice = same session repeated.
const d = (key, name) => ({ name, slots: defs[key] });

const t = (id, name, weekdays, days, recommended = false) => ({
  id,
  version: 1,
  name,
  daysPerWeek: days.length,
  recommended,
  weekdays,
  days,
});

export const templates = [
  t('fullbody-2', 'Full body × 2', [0, 3], [d('fbA', 'Full body A'), d('fbB', 'Full body B')], true),
  t('upper-lower-2', 'Upper / Lower', [0, 3], [d('upperA', 'Upper'), d('lowerA', 'Lower')]),
  t('fullbody-3', 'Full body × 3', [0, 2, 4], [d('fbA', 'Full body A'), d('fbB', 'Full body B'), d('fbC', 'Full body C')], true),
  t('ppl-3', 'Push / Pull / Legs', [0, 2, 4], [d('push', 'Push'), d('pull', 'Pull'), d('lowerA', 'Legs')]),
  t('upper-lower-4', 'Upper / Lower × 2', [0, 1, 3, 4], [d('upperA', 'Upper A'), d('lowerA', 'Lower A'), d('upperB', 'Upper B'), d('lowerB', 'Lower B')], true),
  t('ppl-upper-4', 'Push / Pull / Legs / Upper', [0, 1, 3, 4], [d('push', 'Push'), d('pull', 'Pull'), d('lowerA', 'Legs'), d('upperB', 'Upper')]),
  t('upper-lower-ppl-5', 'Upper / Lower / Push / Pull / Legs', [0, 1, 2, 3, 4], [d('upperA', 'Upper'), d('lowerB', 'Lower'), d('push', 'Push'), d('pull', 'Pull'), d('lowerA', 'Legs')], true),
  t('ppl-upper-lower-5', 'Push / Pull / Legs / Upper / Lower', [0, 1, 2, 3, 4], [d('push', 'Push'), d('pull', 'Pull'), d('lowerA', 'Legs'), d('upperB', 'Upper'), d('lowerB', 'Lower')]),
  t('ppl-6', 'Push / Pull / Legs × 2', [0, 1, 2, 3, 4, 5], [d('push', 'Push'), d('pull', 'Pull'), d('lowerA', 'Legs'), d('push', 'Push'), d('pull', 'Pull'), d('lowerA', 'Legs')], true),
  t('upper-lower-6', 'Upper / Lower × 3', [0, 1, 2, 3, 4, 5], [d('upperA', 'Upper A'), d('lowerA', 'Lower A'), d('upperB', 'Upper B'), d('lowerB', 'Lower B'), d('upperC', 'Upper C'), d('lowerC', 'Lower C')]),
];
