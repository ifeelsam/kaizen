# Design: direction B

The app's look is **direction B**: black background, three activity-style rings (calories, protein, training), and a "Your day" timeline. Every screen in `screens/` is the source of a mockup from the Claude Design canvas:

https://claude.ai/artifact/H1tPEAJusFyU2pCoo6ZQS6 (page "B · Full app")

## How to read the screen files

The `.dc.html` files are design mockups, not app code. They need the canvas runtime to render, so read them as a reference for layout, spacing, copy, colours and motion. Do not port them line by line.

- `{{name}}` is a template value, filled from the `renderVals()` function in the file's `<script>`.
- `sc-for` repeats an element over a list, and `sc-if` shows it only when a condition is true.
- The `<script>` block holds the mock state and the interactions (taps, steppers, timers, drag-to-swap). It describes how each screen should behave.
- The `<helmet>` block holds the shared CSS: keyframes and animation classes.

Build the real screens in React Native from these, using the tokens below.

## Screens

| File | Screen | Tab |
| --- | --- | --- |
| `DirB.dc.html` | Today: three rings, "Your day" timeline, today's workout card | Today |
| `BLog.dc.html` | Log food: typed meal parsed into items with portion steppers; ring preview before and after | Today |
| `BTrain.dc.html` | Train: week strip of 7 days (drag or tap to swap, rest days included), hero card for the selected day, "Plans changed?" fixes, toast with Undo | Train |
| `BPreview.dc.html` | Workout preview: muscle bars, exercise list, Start | Train |
| `BWorkout.dc.html` | Live workout: weight and reps steppers, set chips, "Done · set N", next-exercise card; bottom dock with workout time, sets done and the rest ring (−15 s, +15 s, Start/Skip) | Train |
| `BExercise.dc.html` | Exercise guide: picture, How to and Your history tabs | Train |
| `BDone.dc.html` | Workout done: change against last time, records, skipped exercise with "Add to Saturday" | Train |
| `BHistory.dc.html` | History: month calendar, done days marked, tap a day for its session | Train |
| `BProgress.dc.html` | Progress: trend chart, 7 mini day rings | Progress |
| `BSettings.dc.html` | Settings: targets, default rest time, toggles, units, data | from Today |

Flow: Today → workout card → Preview → Start → Live workout → Finish → Done. Minimizing a live workout returns to Train with the workout still running.

Added after the first build (not in the mockups, decided with Sam):
- **Slide down to minimize.** The live workout is a sheet: drag it down from the top of the page (or tap ⌄) and the app shows behind it. A "workout running" bar (name, time, Resume) sits above the tab bar until it is finished.
- **Exercise photos.** The preview rows (64 px, number as a corner badge), the live workout (a 172 px photo card, tap for the guide), the "Next" card and the guide use the design's own photos (`apps/mobile/assets/exercises/`, from the "Exercise photos" page of the design). They ship inside the app. `apps/mobile/src/exercise/photoSets.ts` says which exercise each photo shows. An exercise the design has no photo for uses the exercise library's own photo (public domain, fetched on first view and kept on the phone) under a dark veil so a bright stock photo sits in the black UI; with neither, or while it loads, a dumbbell icon on a tile. The mockups show a play button on the card; the app shows an "i" instead, because these are stills, not video.
- **Workout states on Today** (`TodayLive`, `TodayRest`, `TodayDone`, and the rules in `WorkoutStates`). While a workout runs, the "Start" card on Today moves to when you started, with a pulsing pink dot, "IN PROGRESS · time" (or "RESTING · time LEFT"), a bar per exercise and Resume; the Log food / Weigh in dock becomes the workout bar (a ring with the exercise photo, or the rest countdown, the exercise and set, and a pink chevron) beside a lime +; the Train tab is pink with a dot. When it is finished the card becomes a summary (time range, minutes, sets, records) that opens the Done screen and the normal dock returns. All of it reads one source, the session row (`apps/mobile/src/workout/snapshot.ts`). The Android ongoing notification (`apps/mobile/modules/workout-notification`) shows the same exercise, set and clock (or rest countdown) while the app is in the background; on iPhone it is a Live Activity on the Lock Screen and in the Dynamic Island, in the system font.
- **Exercise guide** (`BExercise`): built, without the "Watch for" tip (the library has no tips).

- **Onboarding** has its own look (from Sam's Kaizen screens, December 2026), built in `apps/mobile/src/onboarding/`. Colours, icons and sizes are in `ui.tsx`, photos in `apps/mobile/assets/onboarding/`. Font DM Sans 400 and 700 (SIL OFL), lime `#D2FF43`, background `#0B0B0C`, cards `#1B1B1E`, grey `#AAA9AE`, blue `#82CFFF`, rose `#FF8098`. Titles end in a lime full stop. Spacing follows the screen height, with tighter steps under 842, 815, 780 and 710. The logo is always our spiral (`src/ui/Mark.tsx`, from `assets/icon.svg`). The server screens (`Server.tsx`, `ServerArt.tsx`) share this look, and turn orange `#FFAD85` when something fails.

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| `bg` | `#000000` | Screen background |
| `surface-1` | `#1C1C1E` | Cards |
| `surface-2` | `#2C2C2E` | Steppers, chips, inputs |
| `surface-deep` | `#111112`, `#141416` | Inset panels |
| `nav` | `#0A0A0B` | Tab bar, bottom dock |
| `text` | `#F5F5F7` | Primary text |
| `muted` | `#8E8E93` | Secondary text |
| `muted-2` | `#AEAEB2` | Tertiary text on dark cards |
| `lime` | `#D7FF3F` (track `#2A3310`) | Calories |
| `blue` | `#4FC3FF` (track `#0F2D3D`) | Protein |
| `pink` | `#FF5C8A` (track `#3D1520`) | Training, steps, done days |
| `danger` | `#FF6961` | Destructive actions |

- **Font:** Plus Jakarta Sans, weights 400 to 800. Large numbers use tabular figures.
- **Primary button:** a white pill with black text. Secondary buttons are `surface-2` pills.
- **Corners:** 20 to 28 on cards, full pills on buttons and chips. The workout island opens to a 40 corner.
- **Running workout** (island, notification, lock screen): the same three buttons in the same places, less, more, go. Pink is rest. Lime means only "your move" or a new best.

## Motion

- Content rises in with a stagger (18 px up, 0.6 s, ease-out).
- Rings draw in on load; bars grow from zero.
- Sheets slide up from the bottom.
- Numbers bump slightly when they change (set done, stepper tap).
- Today's marker on the timeline pulses.
- Buttons scale down slightly while pressed.
- Respect the system's reduce-motion setting: show the end state with no animation.

In React Native, use Reanimated for these, and react-native-svg for rings and charts.

## Rules

- All designs are original. Do not use Built With Science branding, its trainer's likeness, its lesson content or its illustrations anywhere.
- No guilt banners or streak-shaming copy. A missed day is shown neutrally and offers a fix (move it, shorten it, rest).
