# Device tests for Sam

Things I could not check without a real phone. Tick them off as you try them.

## Step 1: scaffold

I checked: typecheck, `expo-doctor` (20/20), and that the Android bundle builds. I did not run it on a device or emulator.

- [ ] `pnpm install`, then `cd apps/mobile && pnpm android` builds the development build and opens it (needs Android SDK and a phone or emulator)
- [ ] Black splash with the Kaizen spiral, then three tabs: Today, Train, Progress
- [ ] Plus Jakarta Sans shows (heading is heavy, rounded), not the system font
- [ ] Home screen icon is the spiral; long-press and the themed (monochrome) icon looks right

## Step 2: local database

I checked: 26 unit tests (migrations, UUIDv7, outbox writes, soft delete) running the same SQL on Node's SQLite, typecheck, and the Android bundle. I did not run expo-sqlite on a device, so the adapter in `apps/mobile/src/db/open.ts` is untested on a phone.

- [ ] App still opens to the three tabs after a splash (it now waits for the database to open and migrate; a hang on the splash means the migration failed)
- [ ] Kill the app and reopen: still opens (second launch skips the already-applied migration)
- [ ] After a fresh install, clearing app data and reopening also works

## Step 3: seed data

I checked: 11 data tests (ids exist, templates cover 2 to 6 days, food numbers add up), 7 seeding tests on Node's SQLite, typecheck, `expo-doctor`, and that Metro bundles the data (bundle 3.3 MB). I did not run the seeding on a phone.

- [ ] First launch after install is not painfully slow on the splash. It now loads 887 exercises and 244 foods into SQLite once (should be a second or two, then never again)
- [ ] Second launch is as fast as before (catalog version unchanged, nothing reloads)
- [ ] **Foods list is approximate.** Skim `data/foods.txt` for dishes you eat daily (your dal, your rotis) and correct the numbers to your recipes

## Step 4: onboarding

I checked: all the logic with tests (targets maths, program building, weekday assignment, saving, validation, 71 mobile tests), typecheck, `expo-doctor`, and the Android bundle. **I could not run the screens at all** (no phone or emulator here), so layout, animation and keyboard behaviour are all unseen. Expect to find rough edges.

- [ ] Fresh install opens onboarding, not the tabs
- [ ] Progress bar at the top fills one step at a time; Back works from every step except the first
- [ ] Each step's content rises in; with Android's "Remove animations" on, it just appears
- [ ] **About you:** the keyboard does not cover the field you are typing in; typing `72,5` (comma) works; typing `500` snaps to the maximum when you leave the field; leaving it empty puts the old number back; − and + step weight by 0.5
- [ ] **Goal:** choosing "Lose fat" fills a goal weight 5 kg below yours and pace 0.5; a goal weight above yours shows a red message and blocks Continue; the estimated date looks right
- [ ] **Targets:** calories match your own calculation (BMR × activity − 550 for 0.5 kg a week); typing over calories/protein shows "Reset to suggested"; changing activity afterwards resets typed numbers; a very low target shows the "held at a safe floor" note
- [ ] **Training → Program:** only templates for your chosen number of days show, with the recommended one first; you must pick exactly that many weekdays; "First session on" rotates the week (the "Your week" strip shows which session lands on which day)
- [ ] **Reminders:** chips select; the note says reminders switch on later (nothing is scheduled yet)
- [ ] "Start training" lands on the Today tab, and killing and reopening the app now goes straight to the tabs
- [ ] Android back button during onboarding does not exit to a blank screen or a tab

Known gaps in this step (by design, see the plan): no sign-in (needs the server), no Health Connect step or prefill (step 10), reminders are saved but not scheduled (notifications arrive in phase 4), units are metric only (Settings, step 11), and you pick training days with chips rather than dragging (the drag-to-swap week strip is built on the Train tab in step 5).

## Step 5: Train tab

I checked: the schedule logic (swap, rest-shift, short version, move-to-today, undo round-trips) with 64 stats tests, the database layer with 10 tests on a real onboarded database, typecheck, `expo-doctor` and the Android bundle. **The screen and the drag gesture have never run**: no phone or emulator here.

- [ ] Train shows this week (Mon to Sun) with today outlined, the lime ring on the selected day, and "x of y" progress
- [ ] Tap a day: the card below changes (name, exercises and minutes, muscle chips). Rest days show "Rest day"
- [ ] **Drag:** press and hold a today-or-later day (about 0.2 s), drag it onto another day, release. They swap, both cells pop, a toast says what moved. A quick tap still selects (does not start a drag)
- [ ] While dragging, the day under your finger gets a lime outline; dragging over a past day shows no outline and releasing there does nothing
- [ ] Past days cannot be picked up
- [ ] Drag a session onto a rest day: the session moves and the toast says which day becomes the rest day
- [ ] **Undo** in the toast puts both days back; the toast hides itself after about 8 seconds
- [ ] "Swap with <next day>" chip works for today and for a future day; it is not shown on Sunday
- [ ] "Rest today, shift the week" (today must be a training day, with a rest day later this week): today becomes rest, the session moves to the next rest day. Undo restores it
- [ ] "Short on time · 30 min" turns lime, the card shows fewer exercises and about 30 min, and the button reads "Start short version". Tapping again returns to the full workout
- [ ] A future session shows "Do it today" (swaps it with today's)
- [ ] Kill and reopen the app: swaps and the short version are still there
- [ ] Preview, Start workout and See results are visible but disabled: they arrive with the workout flow (step 6)

Not built here: the "Last time" line and progression tips on the card (they need workout history), the History calendar button (step 9), and records in the done summary (step 8).
