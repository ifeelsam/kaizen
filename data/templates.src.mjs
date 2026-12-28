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
  // Added for the program types. Never put deadlift and hinge, or brow and hrow, on the same day where their bodyweight or dumbbell versions would repeat.
  deadlift: m('Deadlift', 'Barbell_Deadlift', 'Stiff-Legged_Dumbbell_Deadlift', 'Hyperextensions_With_No_Hyperextension_Bench'),
  brow: m('Heavy row', 'Bent_Over_Barbell_Row', 'Bent_Over_Two-Dumbbell_Row', null),
  dips: m('Dips', 'Dips_-_Chest_Version', 'Bench_Dips', 'Bench_Dips'),
  skull: m('Triceps, overhead', 'EZ-Bar_Skullcrusher', 'Dumbbell_One-Arm_Triceps_Extension', null),
  hammer: m('Biceps, hammer', 'Hammer_Curls', 'Hammer_Curls', null),
  shrug: m('Traps', 'Barbell_Shrug', 'Dumbbell_Shrug', null),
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
  // Strength A/B: few lifts, 5 sets of 5, add weight when all five are done.
  strA: [s('squat', 5, 5, 5, 5), s('hpush', 5, 5, 5), s('brow', 5, 5, 5), s('triceps', 2, 8, 12), s('core', 2, 10, 15)],
  strB: [s('squat', 5, 5, 5, 5), s('vpush', 5, 5, 5), s('deadlift', 3, 5, 5, 5), s('biceps', 2, 8, 12), s('core2', 2, 10, 15)],
  // Body-part split: one muscle group a day.
  bpChest: [s('hpush', 4, 6, 10), s('ipush', 3, 8, 12), s('dips', 3, 8, 12), s('chestfly', 3, 10, 15)],
  bpBack: [s('vpull', 4, 6, 10), s('brow', 3, 6, 10), s('hrow', 3, 8, 12), s('reardelt', 3, 12, 15), s('hinge', 2, 8, 12, 5)],
  bpShoulders: [s('vpush', 4, 6, 10), s('lateral', 4, 12, 15), s('reardelt', 3, 12, 15), s('shrug', 3, 8, 12), s('core', 2, 10, 15), s('core2', 2, 10, 15)],
  bpArms: [s('biceps', 3, 8, 12), s('triceps', 3, 8, 12), s('hammer', 3, 10, 12), s('skull', 3, 10, 15), s('dips', 2, 8, 12)],
  // Power and size: heavy low-rep upper and lower days, then lighter higher-rep ones.
  upPower: [s('hpush', 4, 3, 6), s('brow', 4, 3, 6), s('vpush', 3, 5, 8), s('vpull', 3, 6, 8), s('triceps', 2, 8, 12), s('biceps', 2, 8, 12)],
  lowPower: [s('squat', 4, 3, 6, 5), s('deadlift', 3, 3, 6, 5), s('legpress', 3, 8, 12, 5), s('legcurl', 3, 6, 10), s('calf', 4, 8, 12)],
  upSize: [s('ipush', 4, 8, 12), s('hrow', 3, 8, 12), s('vpull', 3, 8, 12), s('lateral', 3, 12, 15), s('hammer', 3, 10, 12), s('triceps', 3, 10, 15)],
  // Push/Pull with legs shared between the two days.
  pushQ: [s('squat', 4, 6, 10, 5), s('hpush', 3, 6, 10), s('vpush', 3, 8, 12), s('lateral', 3, 12, 15), s('triceps', 3, 10, 15)],
  pullH: [s('hinge', 3, 6, 10, 5), s('vpull', 3, 6, 10), s('hrow', 3, 8, 12), s('legcurl', 3, 10, 15), s('reardelt', 3, 12, 15), s('biceps', 3, 8, 12)],
  // Torso / limbs.
  torsoA: [s('hpush', 3, 6, 10), s('hrow', 3, 6, 10), s('vpush', 3, 8, 12), s('vpull', 3, 8, 12), s('lateral', 2, 12, 15), s('reardelt', 2, 12, 15)],
  limbsA: [s('squat', 3, 6, 10, 5), s('hinge', 3, 8, 12, 5), s('biceps', 3, 8, 12), s('triceps', 3, 8, 12), s('calf', 3, 12, 15), s('core', 2, 10, 15)],
  limbsB: [s('lunge', 3, 8, 12), s('glute', 3, 8, 12, 5), s('legcurl', 3, 10, 15), s('hammer', 3, 10, 12), s('skull', 3, 10, 15), s('calf', 3, 12, 20), s('core2', 2, 10, 15)],
  // Main lifts: a day each for squat, bench, deadlift and overhead press, with a little help work.
  mlSquat: [s('squat', 4, 4, 6, 5), s('legpress', 3, 8, 12, 5), s('legcurl', 3, 8, 12), s('calf', 3, 10, 15), s('core', 3, 10, 15)],
  mlBench: [s('hpush', 4, 4, 6), s('ipush', 3, 8, 12), s('dips', 3, 8, 12), s('hrow', 3, 8, 12), s('triceps', 3, 10, 15)],
  mlDead: [s('deadlift', 4, 3, 5, 5), s('brow', 3, 6, 10), s('vpull', 3, 8, 12), s('biceps', 3, 8, 12), s('core2', 2, 10, 15)],
  mlPress: [s('vpush', 4, 4, 6), s('ipush', 3, 8, 12), s('lateral', 3, 12, 15), s('reardelt', 3, 12, 15), s('triceps', 2, 10, 15)],
  // Chest and back / shoulders and arms / legs.
  cbAck: [s('hpush', 4, 6, 10), s('vpull', 3, 6, 10), s('ipush', 3, 8, 12), s('hrow', 3, 8, 12), s('chestfly', 2, 10, 15), s('reardelt', 2, 12, 15)],
  saArms: [s('vpush', 4, 6, 10), s('lateral', 3, 12, 15), s('biceps', 3, 8, 12), s('triceps', 3, 8, 12), s('hammer', 2, 10, 12), s('skull', 2, 10, 15)],
};

// [key, display name] pairs. Same key twice = same session repeated.
const d = (key, name) => ({ name, slots: defs[key] });

/** The program types, in the order the picker shows them. Every template belongs to one. */
export const programTypes = [
  { id: 'fullbody', name: 'Full body', blurb: 'The whole body each session. Simple, and good when you train 2 or 3 days.' },
  { id: 'upperlower', name: 'Upper / Lower', blurb: 'Upper body one day, lower the next. Each muscle twice a week.' },
  { id: 'ppl', name: 'Push / Pull / Legs', blurb: 'Pushing, pulling and legs on their own days. Scales from 3 to 6 days.' },
  { id: 'bodypart', name: 'Body-part split', blurb: 'One muscle group a day: chest, back, shoulders, arms, legs.' },
  { id: 'strength', name: 'Strength A/B', blurb: 'Two sessions on a few heavy lifts, 5 sets of 5, adding weight each time.' },
  { id: 'powersize', name: 'Power & size', blurb: 'Heavy low-rep upper and lower days, then lighter higher-rep ones.' },
  { id: 'pushpull', name: 'Push / Pull', blurb: 'Two sessions repeated, with legs shared between them.' },
  { id: 'chestback', name: 'Chest & back / Shoulders & arms / Legs', blurb: 'Three sessions pairing opposing muscles. 3 days, or twice over in 6.' },
  { id: 'torsolimbs', name: 'Torso / Limbs', blurb: 'Chest, back and shoulders one day, legs and arms the next.' },
  { id: 'mainlifts', name: 'Main lifts', blurb: 'A day each for squat, bench press, deadlift and overhead press.' },
];

const t = (id, type, name, weekdays, days, recommended = false) => ({
  id,
  type,
  version: 1,
  name,
  daysPerWeek: days.length,
  recommended,
  weekdays,
  days,
});

export const templates = [
  t('fullbody-2', 'fullbody', 'Full body × 2', [0, 3], [d('fbA', 'Full body A'), d('fbB', 'Full body B')], true),
  t('upper-lower-2', 'upperlower', 'Upper / Lower', [0, 3], [d('upperA', 'Upper'), d('lowerA', 'Lower')]),
  t('fullbody-3', 'fullbody', 'Full body × 3', [0, 2, 4], [d('fbA', 'Full body A'), d('fbB', 'Full body B'), d('fbC', 'Full body C')], true),
  t('ppl-3', 'ppl', 'Push / Pull / Legs', [0, 2, 4], [d('push', 'Push'), d('pull', 'Pull'), d('lowerA', 'Legs')]),
  t('upper-lower-4', 'upperlower', 'Upper / Lower × 2', [0, 1, 3, 4], [d('upperA', 'Upper A'), d('lowerA', 'Lower A'), d('upperB', 'Upper B'), d('lowerB', 'Lower B')], true),
  t('ppl-upper-4', 'ppl', 'Push / Pull / Legs / Upper', [0, 1, 3, 4], [d('push', 'Push'), d('pull', 'Pull'), d('lowerA', 'Legs'), d('upperB', 'Upper')]),
  t('upper-lower-ppl-5', 'ppl', 'Upper / Lower / Push / Pull / Legs', [0, 1, 2, 3, 4], [d('upperA', 'Upper'), d('lowerB', 'Lower'), d('push', 'Push'), d('pull', 'Pull'), d('lowerA', 'Legs')], true),
  t('ppl-upper-lower-5', 'ppl', 'Push / Pull / Legs / Upper / Lower', [0, 1, 2, 3, 4], [d('push', 'Push'), d('pull', 'Pull'), d('lowerA', 'Legs'), d('upperB', 'Upper'), d('lowerB', 'Lower')]),
  t('ppl-6', 'ppl', 'Push / Pull / Legs × 2', [0, 1, 2, 3, 4, 5], [d('push', 'Push'), d('pull', 'Pull'), d('lowerA', 'Legs'), d('push', 'Push'), d('pull', 'Pull'), d('lowerA', 'Legs')], true),
  t('upper-lower-3', 'upperlower', 'Upper / Lower / Upper', [0, 2, 4], [d('upperA', 'Upper A'), d('lowerA', 'Lower'), d('upperB', 'Upper B')]),
  t('strength-3', 'strength', 'Strength A/B × 3', [0, 2, 4], [d('strA', 'Strength A'), d('strB', 'Strength B'), d('strA', 'Strength A')]),
  t('chestback-3', 'chestback', 'Chest & back / Shoulders & arms / Legs', [0, 2, 4], [d('cbAck', 'Chest & back'), d('saArms', 'Shoulders & arms'), d('lowerA', 'Legs')]),
  t('strength-4', 'strength', 'Strength A/B × 4', [0, 1, 3, 4], [d('strA', 'Strength A'), d('strB', 'Strength B'), d('strA', 'Strength A'), d('strB', 'Strength B')]),
  t('powersize-4', 'powersize', 'Power & size', [0, 1, 3, 4], [d('upPower', 'Upper power'), d('lowPower', 'Lower power'), d('upSize', 'Upper size'), d('lowerB', 'Lower size')]),
  t('pushpull-4', 'pushpull', 'Push / Pull × 2', [0, 1, 3, 4], [d('pushQ', 'Push'), d('pullH', 'Pull'), d('pushQ', 'Push'), d('pullH', 'Pull')]),
  t('torsolimbs-4', 'torsolimbs', 'Torso / Limbs × 2', [0, 1, 3, 4], [d('torsoA', 'Torso A'), d('limbsA', 'Limbs A'), d('upperB', 'Torso B'), d('limbsB', 'Limbs B')]),
  t('mainlifts-4', 'mainlifts', 'Main lifts', [0, 1, 3, 4], [d('mlSquat', 'Squat day'), d('mlBench', 'Bench day'), d('mlDead', 'Deadlift day'), d('mlPress', 'Press day')]),
  t('bodypart-5', 'bodypart', 'Body-part split', [0, 1, 2, 3, 4], [d('bpChest', 'Chest'), d('bpBack', 'Back'), d('bpShoulders', 'Shoulders'), d('bpArms', 'Arms'), d('lowerA', 'Legs')]),
  t('chestback-6', 'chestback', 'Chest & back / Shoulders & arms / Legs × 2', [0, 1, 2, 3, 4, 5], [d('cbAck', 'Chest & back'), d('saArms', 'Shoulders & arms'), d('lowerA', 'Legs'), d('cbAck', 'Chest & back'), d('saArms', 'Shoulders & arms'), d('lowerB', 'Legs')]),
  t('upper-lower-6', 'upperlower', 'Upper / Lower × 3', [0, 1, 2, 3, 4, 5], [d('upperA', 'Upper A'), d('lowerA', 'Lower A'), d('upperB', 'Upper B'), d('lowerB', 'Lower B'), d('upperC', 'Upper C'), d('lowerC', 'Lower C')]),
];
