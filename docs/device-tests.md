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

## Step 6: workout flow

I checked: progression rule (9 tests), workout database layer (start, resume, log, finish, discard, last-time lookup, rest state: 20 tests), cursor helpers (34 tests), typecheck, `expo-doctor` and the Android bundle. **None of the three screens (Preview, live Workout, Done) has ever run**: no phone or emulator here.

- [ ] Train → Preview opens the preview: muscle bars, exercise list with "last 35 kg × 9", "first time" and the ↑/↓ tips, Start workout at the bottom
- [ ] Train → Start workout (or Preview → Start) opens the live workout. Back from Preview returns to Train
- [ ] First time on an exercise: weight starts at 0 with a "First time: find a weight…" note. Steppers move weight by 2.5 kg and reps by 1
- [ ] "Done · set N" logs the set, the chip turns lime, the rest ring starts counting down, "Sets done" goes up. The next set starts at the weight you just lifted
- [ ] After the last set of an exercise it moves to the next one on its own. "Next" and "Skip <exercise>" jump ahead
- [ ] Rest dock: −15 s / +15 s change the running rest (or the next rest when not resting); Skip stops it; Start starts one. The rest length starts at your default (90 s) and changing it here does not change the default
- [ ] **Survives closing:** log two sets, force-close the app mid-rest, reopen, go to Train: it says "Resume workout", the logged sets are still lime and the rest timer shows the correct time left (or is over)
- [ ] **Screen off:** during a rest, lock the phone and wait. Expect NO sound or notification: the alert for rest ending with the screen off needs notifications (phase 4). Foreground only: a short vibration when the rest ends. Please confirm the vibration happens and the workout clock stays right after unlocking
- [ ] Minimize (⌄) returns to Train with the workout still running; Resume reopens it
- [ ] Finish with sets left asks "Finish workout?" with Keep going / Discard workout / Finish. Discard removes it as if it never happened (Train shows the day as not done)
- [ ] Done screen shows time, sets, volume, and a "% more/less volume than last <day>" pill once you have done the same day twice; skipped exercises are listed in calm wording
- [ ] Do the same workout a second time a few days later: weights are prefilled from last time (and go up by the step if you hit the top of the rep range on every set)

Not built in this step: the records card on Done (step 8: it needs the stats package), "Add to <day>" for skipped exercises, the exercise guide screen, reorder / add exercise in Preview, the 5-minute warm-up, editing a logged set, and the "Sets this week" card.

## Step 7: food log

I checked: nutrition maths and portion helpers (26 tests), the food database layer (search, favourites, custom foods, saving a meal atomically, day totals, recent foods: 32 tests, all against Node's SQLite), typecheck, `expo-doctor` and the Android bundle. **The Log screen and the custom food form have never run**: no phone or emulator here.

- [ ] Today has a "Log food" button (Today is otherwise a placeholder until step 9). It opens "Log <meal>", with the meal picked from the time of day (before 11 breakfast, then lunch, snack from 3 pm, dinner from 6 pm and late night); tapping a chip changes it
- [ ] Type `roti`: results appear instantly, best match first ("Roti, plain" on top), each with "1 roti · 119 cal · 4 g protein". Typing `dal tadka` or `tadka dal` both find "Dal tadka". `%` and `_` find nothing
- [ ] Tap a result: it moves into the list above with a portion stepper. `+` / `−` change by 1 for rotis, by ½ for katori / bowl / glass; `−` at the smallest amount removes it. Tapping the amount text cycles through the food's portions and grams
- [ ] The bottom sheet updates as you change amounts: "+N cal", "Day goes to X of <your target>", and the two rings show the day before (solid) and after (dim extension). It fills no further than a full ring when you go over
- [ ] "Add to <meal>" saves and closes. Opening Log again shows what you ate under **Recent**; ☆ on a row makes it a **Favourite** (★) and it appears under Favourites
- [ ] "Make your own food": saving with empty or silly numbers shows a message and does not save; a good one comes back to Log with the food already added. It then shows up in search, with its portion if you gave one
- [ ] Airplane mode: everything above still works
- [ ] Keyboard does not hide the bottom sheet's button or the field you are typing in

Today's totals are not shown anywhere yet (the rings and "Your day" timeline are step 9), so a saved meal is only visible via Recent for now. The phase 3 seam is the TODO at the top of the search effect in `apps/mobile/src/app/log.tsx`.

## Step 8: stats

I checked: 134 stats tests (the rules, with edge cases for a swapped day, a rest day, a short version, a deleted set, a set edited a week later, week and year boundaries), then deliberately broke five rules in the code and confirmed the tests caught each one; 7 more tests for the records query on a real database; typecheck, `expo-doctor` and the Android bundle. **The only screen change is the records card on Done, which has never run.**

- [ ] Do the same workout twice (a few days apart, or twice in a row), beating a set the second time: the Done screen shows "N new records" with the exercise, what you beat ("Heaviest set · 35 kg × 10", "Most reps at 35 kg · 14") and the gain in lime (+5 kg, +1 rep)
- [ ] First time you ever do a workout: no records card at all (nothing to beat)
- [ ] At most one record per exercise, and matching your old best is not a record
- [ ] The streak, trend weight, weekly muscle sets and logging consistency are **not on any screen yet**: they appear with Today and Progress in step 9. Nothing to check on the phone for them beyond the tests

How the rules read, in case any of them is not what you want (they are one-line changes in `packages/stats/src`):
- **Streak (weeks):** a week is met when you finished at least as many sessions as the plan for that week had (after swaps, rest days and shifts). A week still in progress never breaks it. A completed week with a session missing resets it to zero. A week you planned nothing and did nothing is skipped; training in it counts.
- **Records:** heaviest set (weight), most reps at a weight you have used before, then estimated 1-rep max (Epley, sets up to 12 reps). Warm-ups never count.
- **Trend weight:** each day moves the trend a tenth of the way toward that day's weight; after a gap the new reading counts for more.
- **Logging consistency:** days with at least one meal in the last 7 days, today included.

## Step 9: Today, Progress and History

I checked: new stats (trend rate, pace status, month grid, recent-weeks workouts: 19 tests), the day timeline and chart geometry (20 tests), and the queries behind Today, Progress and History on a real database (19 tests), typecheck, `expo-doctor` and the Android bundle. **None of the new screens, the rings animation or the chart has ever run**: no phone or emulator here. This is the biggest unseen UI so far, so expect visual rough edges.

**Today**
- [ ] Rings draw in one after another (calories lime, protein blue, steps pink). With "Remove animations" on they just appear. Numbers next to them match what you logged
- [ ] Steps shows "— / 5k" until Health Connect is connected (step 10). That is expected
- [ ] "Your day": weigh-ins, meals (with kcal) and finished workouts in time order; a white "now" marker; today's planned workout card with a Start button (opens Preview); one "＋ Log" prompt for the next usual meal not yet logged (none late in the evening)
- [ ] "N cal to go" at the right of the heading; when you are over it says "N cal over" (no warning colour)
- [ ] "＋ Log food" (lime) and "Weigh in" at the bottom. Weigh-in opens a one-number screen starting from your last weight; saving returns to Today and the entry appears in the timeline
- [ ] The Log screen opened from a "＋ Log" prompt starts on that meal
- [ ] No Settings button yet (step 11)

**Progress**
- [ ] With 2+ weigh-ins over a week: a big trend weight, "−x kg" since start, the white trend line, grey dots for each reading, the dashed lime target-pace line, "Losing x kg a week since <date>" and "x kg behind/ahead of target pace" (with "Too early to read much into it" in the first two weeks)
- [ ] With no weigh-in: a "Your trend starts with a weigh-in" card and a button
- [ ] "Your week": seven small rings, today's letter bold. Cards: Workouts (done of planned, last 3 weeks), Food logged (x of 7 days), Workout streak (weeks, best)
- [ ] Log a meal and a weigh-in, come back to the tab: numbers update without restarting

**History** (calendar button at the top right of Train)
- [ ] Month calendar starting on Monday; trained days pink, today ringed, planned future days have a small dot; ‹ › change month
- [ ] Tap a day: the card shows the workout (time, volume) with "Open workout" for a finished one, "Planned" for a future session, "Rest day", and "Not done. No harm done." for a missed one
- [ ] Train → a finished day's "See results" now opens that workout's Done screen

Decisions to confirm: the third ring is **steps** (as in every mockup; the README said "training"), target 5,000 steps for now. The "Weigh in" button is a separate button next to "Log food" rather than one combined bar.

## Step 10: Health Connect

What I checked, and what I could not:
- **Sync engine (TypeScript): 39 tests** against a fake Health Connect that follows the real rules (changes by token, write replaces only with a higher version, our own writes show up again with our package as origin). They cover: skipping our own records, a token taken before the first read so nothing arriving mid-sync is lost, an expired token re-reading 30 days without duplicates, one Changes token per type, permissions per type, a failure in one type not blocking the others, never writing back what came from Health Connect, ignoring a deletion made in Health Connect of something we wrote, writes with our UUID as `clientRecordId` and `updated_at` as `clientRecordVersion`, and not writing anything twice. I broke five of those rules on purpose and the tests caught each one.
- **Kotlin module: compiles** against the real Health Connect library (1.1.0) with Gradle. The exercise type codes were read from the library itself.
- **Manifest:** the config plugin's output (permissions, the rationale intent, the Health Connect package visibility) is in the generated `AndroidManifest.xml`.
- **Not checked by me until you do it on the phone:** the actual reads and writes against real Health Connect data, the permission screen, and anything that depends on real data from a smart scale or another app.

On your phone (Android 14 or newer has Health Connect built in; older versions need the Health Connect app from Google Play):
- [ ] Build and install the dev build again (`cd apps/mobile && pnpm android`): this step added native code
- [ ] Onboarding now has a **Health Connect** step right after "where your data lives" (second, not eighth: it has to come before "About you" so your weight can be filled in). Each option is its own switch; "Allow selected" opens the system permission screen
- [ ] If you allow "Read weight" and Health Connect has a recent reading, your weight is filled in on the About screen
- [ ] Skipping the step (not allowing anything) lets you continue and nothing breaks
- [ ] Open Health Connect → App permissions → Kaizen: the permissions you allowed are listed, and the "why we want this" screen opens Kaizen
- [ ] **Steps:** with steps in Health Connect (Google Fit, a watch, or the phone's own counter), Today's pink ring and "Steps" number fill in after the app opens or comes back to the front
- [ ] **Weight in:** a reading from a smart scale or another app appears in Progress and moves the trend. It never shows up twice
- [ ] **Weight out:** log a weigh-in in Kaizen; within a few seconds it appears in Health Connect → Body measurements → Weight, once. Edit or delete it in Kaizen and Health Connect follows. Deleting it in Health Connect does NOT delete it in Kaizen
- [ ] **Workouts out:** finish a workout; it appears in Health Connect as a strength training session titled with the workout name. Discarding or deleting it removes it
- [ ] **Meals out:** save a meal; Health Connect → Nutrition shows one entry with calories, protein, carbs and fat
- [ ] **Workouts in:** a walk or run recorded by another app shows on Today's timeline ("Walk", "Run", with minutes)
- [ ] Nothing Kaizen wrote comes back as an "outside" workout or weigh-in (no doubles)
- [ ] Revoke one permission in Health Connect settings: the other types keep working and the app does not crash
- [ ] Not tested anywhere yet, so please watch for it: a token that expires (leave the app unopened for over 30 days: it should re-read the last 30 days with no duplicates)

Known gaps, by design for this step:
- **Background sync** was missing here; it is built now, see "Syncing with the app closed" below.
- **Height is not read** (only weight prefills); that needs one more permission.
- **The first weigh-in from onboarding is written to Health Connect** as a manual entry. If its weight was filled in from Health Connect you will see that reading twice there.
- **Outside workouts show on Today only**, not yet on Train.
- **Two phones on one server (phase 2):** each phone reads its own Health Connect, so the same outside workout could be imported by both. That needs a dedupe rule when sync arrives.
- iPhone and Apple Health: phase 4.

### What I tried on the emulator (step 10), and what it showed
The first install on the `Pixel_9a` emulator (Android 37, 16 KB pages, Health Connect included) failed with "Activity class ... does not exist". That was stale package state, not the app: after Sam uninstalled and I reinstalled (`./gradlew :app:installDebug`, arm64 only) it starts and runs. See "Emulator run" at the end for what I saw working.

## Step 11: Settings (last step of phase 1)

I checked: settings storage and validation (28 tests), target suggestion, the JSON export (live rows only, no catalog, no phone-only tables), unit conversion (a weight typed in pounds comes back as the same pounds for every 2.5 lb step up to 700 lb), typecheck, `expo-doctor` and the Android bundle. **The Settings screen, the share sheet and the unit switch across the other screens have never run.**

- [ ] Rebuild the dev build first (`cd apps/mobile && pnpm android`): this step added `expo-file-system` and `expo-sharing`
- [ ] A gear button at the top right of **Today** and of **Progress** opens Settings; ‹ returns
- [ ] **Goal and targets:** changing the goal chips works; "Lose fat" / "Build muscle" show a goal weight and pace chips, "Maintain" hides them. Calories, protein and steps fields save as you change them (leave and come back: still there). When your goal or latest weight no longer matches the numbers, a "Use the suggestion" button appears and applies the formula's calories and protein
- [ ] Silly values are refused with a message and nothing changes
- [ ] **Default rest:** −/+ change it by 15 s (0:15 to 10:00); start a workout and the rest ring starts at that length
- [ ] **Units → lb:** weights show in pounds on Progress (trend weight, change, chart label), the weigh-in screen (and a weight you enter in lb is shown back as the same lb), Today's timeline, the workout (steppers move 5 lb, set chips, "Up from…"), Preview ("last 135 lb × 8"), Done (volume, records), History and Train volume. Switching back to kg restores everything. Nothing stored changes: still kg
- [ ] In lb mode the progression rule is still kg underneath, so "add weight" next time is about 5.5 lb (2.5 kg), not a round 5. Tell me if you want pound-based steps
- [ ] **Health Connect section** (Android): Allowed / switches match what you granted; "Allow selected" opens the system screen; "Sync now" reports what it wrote and removed
- [ ] **Export:** "Export" opens the share sheet with `kaizen-export-<date>.json`. Open it: it has your weigh-ins, meals, workouts, program and profile, and no exercise or food catalog

Left out of Settings on purpose:
- **"Signed in with Google"**: needs the server (phase 2); the card says "This phone".
- **"Week starts on"**: the whole app counts weeks from Monday; a Sunday start touches the streak, calendar and schedule and should be its own change.
- **Distance and body-measurement units**: there is nothing in the app that shows either yet.
- **"Delete all my data"**: a destructive wipe has to decide what happens to deletions once there is a server (tombstones versus erase), so it waits for phase 2.
- **Changing your program** from Settings (it shows the name only).

## Editing finished workouts, and fixes found on the emulator

- [ ] **Edit a finished workout:** Done screen "Edit workout", and the Train tab's finished-day card "Edit workout", reopen it. Tap a set chip: the button reads "Update set N" and corrects that set without starting rest. "+ Add set" adds one; "Remove set N" asks first. Tap a progress segment to jump to another exercise (also a finished one). Finish again: the duration stays the original, volume and sets update
- [ ] After re-finishing, the session in Health Connect is rewritten with the new version (not duplicated)
- [ ] Not supported yet: a second, different workout on the same day. "Discard workout" is hidden for a reopened workout
- [ ] **Health Connect permission request** no longer hangs on "Asking...": grant all on the system screen, return to the app, rows show "Allowed". (On the emulator the system result was lost although the permissions were granted; the app now also checks when it comes back to the foreground.) Check on a real phone too
- [ ] **First load after onboarding:** Today, Train and Progress fill in without switching tabs first

## Emulator run (Pixel_9a, Android 37), what I saw working

Fresh install, driven through adb: welcome, Health Connect step with the real system permission screens, About (weight prefilled from Health Connect), Goal, Targets, Training, Program, Reminders, Today (rings, timeline), Train (week strip, hero, fix chips, disabled "Planned for <day>" on future days), Progress, History, Settings, food search and log (meal reached Health Connect within seconds), weigh-in, live workout (set chips, rest ring, finish alert), Done screen (time, sets, volume, "Not done today"), reopen and edit (volume 70 to 110, time unchanged at 0:42), lb units (73 kg shows 160.9 lb, switched back to kg), Export (share sheet opens with the JSON; file has 14 tables, no catalog).

Not checked, needs real use: drag-to-swap gesture on the week strip, Health Connect reads of data from other apps (the emulator had none), steps, the rest timer with the screen off or the app in the background, minimize and resume of a workout, reminders (notifications), Remove set and Add set (covered by unit tests only), and anything on iOS.
- The faded gear button floating on the right edge is the Expo dev menu button, not part of the app. Turn it off in the dev menu ("Tools button") to see the real top-right corner.

## Phase 2, step 4: connecting a server (app)

**What I ran:** the real app on the emulator against the real Go server on this computer (`10.0.2.2` is the emulator's name for it). I created the admin from Settings, the phone's existing data (profile, program, the session with 16 sets, the weigh-in) reached the server, a weigh-in saved afterwards arrived about 6 seconds later without pressing anything, and Sign out revoked the device on the server. I then signed the emulator out again and stopped the server, so it is back to "This phone". Separately, `src/sync/e2e.test.ts` runs the app's engine against the real server binary, including a wiped phone restoring everything.

**Wipe and restore, done on the emulator (with Sam's go-ahead):** I cleared the app's data, opened it, chose "My server" on the first screen and signed in. It skipped onboarding and landed on Today with the same targets, both weigh-ins, the "Upper" session (110 kg) and the 5-day program; the database had every row back, an empty outbox and the sync position at 55.

**Android 17 asks permission to reach your home network.** The prompt "Allow Kaizen to find, connect to, and determine the relative position of nearby devices?" is the `ACCESS_LOCAL_NETWORK` permission. If it is declined, a server on `192.168.x.x` / `10.x` looks unreachable (it used to hang forever; now it times out after 20 s with a message that mentions the permission). Allow it in Settings, Apps, Kaizen, Permissions. An address on the internet (https) or Tailscale is not affected, as far as I could tell; check on your phone.

- [ ] Rebuild the dev build (`cd apps/mobile && pnpm android`): this step added `expo-secure-store` and allowed plain http for home-network servers
- [x] **Restore on a wiped phone** (emulator, see above). Still worth doing once on your phone: run the server (see below), connect from Settings and let it sync. Uninstall the app (or clear its data), install it again, and on the first screen choose "My server", sign in with the same name and password. You should land on Today with your workouts, meals, weigh-ins, targets and program, and no onboarding questions
- [ ] **Two phones:** sign both in to one account; log a meal on one, it appears on the other after its next sync (open the app, or wait up to 15 minutes); delete a set on one, it disappears on the other
- [ ] Sign in with a wrong password: the screen says "Wrong name or password."; ten wrong tries lock that name for 15 minutes
- [ ] **Join with an invite:** on the server make an invite (`POST /api/invites` as the admin; the dashboard does this in a later step), paste the link or just the code on a second account's phone
- [ ] Airplane mode: save a meal, nothing breaks; turn it off, it syncs within a minute of the next open or save
- [ ] The token is not in the JSON export (Settings, Export)
- [ ] Server address checks: `https://` anywhere works; `http://` to a public name is refused with a message; `http://192.168.x.x:8420` and a Tailscale address work
- [ ] Revoke the phone on the server (`DELETE /api/devices/<id>`) while the app is open: Settings shows "The server signed this phone out", "Sign in again" works and nothing on the phone is lost

To run the server for these tests, from `server/`: `DATA_DIR=/tmp/fit-data ADDR=:8420 go run ./cmd/fitness`. The Docker image is covered under step 8 below.

## Phase 2, step 6: backups

I ran: a backup taken from the running server, restored into an empty folder, a second server started from it and signed in with the same password, 55 of 55 rows present; a junk file refused. Not run: the nightly timer itself (it needs a night; the schedule arithmetic is unit tested) and the Docker `exec` form.

- [ ] Leave the server running over a night: `/data/backups` has a new file in the morning and never more than `BACKUP_KEEP`
- [ ] Set `BACKUP_DIR` to a folder on another disk and confirm the files appear there

## Phase 2, step 7: web dashboard

I ran it in a real browser (headless Chrome driven by a script) against the real server and your emulator's data: sign-in, History (the Upper session, 110 kg, the weigh-in), Streaks, Account and People; making an invite link, a second browser joining with it, the link refusing a second use, the admin removing that member, and the removed person's browser falling back to the sign-in page. Not checked: a phone-sized browser, Safari and Firefox, and a server with weeks of real data.

- [ ] Open the server address in your own browser: first visit on a new server offers to create the admin; later visits show Sign in
- [ ] History shows your last workouts with the right weights, and the weights use pounds if you chose lb in the app
- [ ] Streaks agree with the Progress tab in the app (current and best weeks)
- [ ] An invite link opened on a phone's browser shows the join page; the same link pasted into the app's "Join with invite" also works

## Phase 2, step 8: Docker image and compose

**I ran** (Docker Desktop on this Mac, arm64): `docker compose up -d --build` from the repo root builds the dashboard and the server into one image (25.5 MB, runs as user 65532), the container reports healthy, serves the dashboard and the API, creates the admin, and after the container is removed and re-created the account and password are still there (the named volume). `docker exec <container> /fitness backup` writes into `/data/backups`. The same Dockerfile also builds for `linux/amd64`. I removed the test container, volume and images afterwards, and quit Docker Desktop, which I had started.

**Not run:** the amd64 image (only built, not started), a real reverse proxy with https, Tailscale, and publishing the image (the name in the compose file is a placeholder until the repo exists).

- [ ] On the machine that will host it: `docker compose up -d --build`, open `http://<its address>:8420`, create the admin, connect your phone to that address
- [ ] Put it behind your reverse proxy with https and set `PUBLIC_URL` to the public address, then make an invite link: it should start with that address
- [ ] Restart the machine: the container comes back by itself (`restart: unless-stopped`) with your data
- [ ] If you use a bind mount (`./data:/data`) instead of the named volume, `chown 65532:65532 data` first, or the server cannot write its database

## Keyboard covering text fields (fixed)

The app draws edge to edge, where Android no longer resizes the window for the on-screen keyboard, so fields near the bottom ended up behind it. Every screen with text fields (onboarding, Settings, Log food, Make your own food) now lifts above the keyboard and scrolls a hidden field into view (`apps/mobile/src/ui/Keyboard.tsx`). Checked on the emulator in Settings with the docked keyboard: the "Steps a day" field at the bottom of the screen moved up above the number pad.

- [ ] On your phone: onboarding "My server" step, Settings, "Make your own food": tap the lowest field on each; it should end up visible above the keyboard
- [ ] Tap Next/Go on the keyboard in the password field: it signs in



## Swipe down on the live workout, exercise pictures and the guide

**Checked on the emulator:** dragging the live workout down slides it away with the app showing behind it, and the workout keeps running; tapping the "Upper, Resume" bar above the tabs brings it back exactly as it was (same exercise and set, rest timer intact); scrolling the page and then dragging down scrolls back up instead of dismissing; the preview and the workout show the pictures after the first view (downloaded then); the guide opens from the picture card and from a preview row.

- [ ] On your phone, in a real workout: swipe the sheet down with a thumb from the top of the page; check it does not trigger when you tap the − / + buttons or scroll
- [ ] The photos are the design's dark-gym ones and match their exercise (bench press, rows, lat pulldown, triceps pushdown, shoulder press with dumbbells, squat, bicep curl with dumbbells, Romanian deadlift, leg extension, calf raise machine). They are inside the app, so they show with no signal. Every other exercise shows the exercise library's photo under a dark veil: it downloads the first time you open that exercise (a dumbbell icon until then, and with no signal) and is kept on the phone. 14 rare exercises have no photo at all and keep the icon
- [ ] The picture card and rows look right on your screen size (the card is a fixed 172 px high; on a short phone the set chips sit just under the bottom panel and the page scrolls)
- [ ] Your history on the guide screen: do a couple of workouts with an exercise, finish them, open its guide: best set, the change since the first workout, the chart and the list agree with what you lifted
- [ ] Minimized workout: the bar's clock keeps running while the app is open
\n

## Workout states on Today (0.2.3)

**Checked on the emulator:** Start from Today, log sets, minimize: the card shows "In progress" with the clock and "Exercise 1 of 6" with the first bar filling; the bar at the bottom shows the exercise, "Set 2 of 3 · 4:08 in", the lime + and a pink Train tab with a dot; after a set, the card says "Resting · 1:21 left" and the bar's ring counts down the rest; Finish gives the "Done · 4:41 to 4:53" summary card (12 min, 3 sets) and brings back the Log food / Weigh in buttons. Duplicate outside walks and the "only one workout" rule are covered by unit tests.

**Not checked on a device:**
- The "Finish or discard?" question for a workout open more than 3 hours with nothing logged (the rule is unit tested; the dialog itself was not triggered).
- The "Another workout is still running" dialog when starting a second workout.

- [ ] Start a workout, leave the app for a few minutes, come back: the clock is right, and if a rest was running it shows the right time left (or none)
- [ ] Start a workout from Train while another is running: you are asked to finish or discard it
- [ ] Leave a workout open with nothing logged for 3+ hours, open the app: "Finish or discard?" appears once
- [ ] The pulsing dot and the bar look right on your phone (the bar sits above the tab bar, the lime + does not overlap the pill on a narrow screen)
- [ ] On a day Health Connect gives the same walk twice, Today shows it once

## Workout notification (0.2.4)

**Replaced on Android** by "Live workout: island, notification, lock screen" at the end of this file. The checks here no longer apply.

**Checked on the emulator (a fresh install on a scratch Android 37 emulator):** starting a workout and leaving the app posts an ongoing, silent notification (dumbbell icon, title "Barbell Squat", text "Full body A · set 1 of 3", the system's own counting-up clock); coming back to the app removes it.

**Not checked:** the expanded look of the notification on a real phone's shade, the countdown during a rest, what happens when you finish the workout while the app is in the background (there is no way to from the app), and the permission prompt on first workout (granted by command on the emulator).

**Known limits:** the clock is drawn by Android, so it keeps ticking with the app asleep, but the text (exercise, set) only updates when the app is running. If a rest ends while the app is asleep the notification keeps showing "Resting" at 0:00 until you open the app. Android 14+ lets you swipe an ongoing notification away; it comes back the next time you leave the app.

- [ ] Start a workout, press Home: the notification appears with the right exercise and a ticking clock
- [ ] Log a set, so a rest starts, press Home: "Resting" with a countdown and the next set
- [ ] Tap the notification: the app opens to where you were
- [ ] Come back to the app: the notification is gone. Finish the workout: it does not come back when you leave
- [ ] First workout on Android 13+: a permission question appears once. Say no: the workout still works

## What you really burn (0.3.0)

**Checked on the emulator:** with a single weigh-in and no food logged, Progress shows the "What you really burn" card in its waiting state ("After about three weeks of weighing in and logging food..."). The sums and the rules are unit tested (stats: `adaptive.test.ts`; app: food per day, the profile's id and sex, and remembering "Not now").

**Not checked on a screen:** the card once there is enough data (it needs about three weeks of weigh-ins and two weeks of logged food), the "Change to N" button, and "Not now".

- [ ] After 3 weeks of weighing in and logging most days: Progress shows a number that is believable for you (compare with what a calculator says)
- [ ] When your target is 100+ kcal away from the suggestion: the "Change to N" and "Not now" buttons show; "Change to N" updates the target on Today and in Settings; "Not now" hides it until the suggestion changes
- [ ] Days you barely logged (under 800 kcal) do not drag the number down

## Barcode scanning (0.4.0)

**Checked (a scratch Android 37 emulator against a throwaway server):** the server looked up Nutella's real barcode (3017620422003) in Open Food Facts and returned 539 kcal, 6.3 g protein, 57.5 g carbs, 30.9 g fat per 100 g; a second ask was answered from the saved copy in milliseconds; a made-up code returned "not found", a non-barcode a 400. In the app, with that server connected, typing the number on the scan screen and tapping Look up put "Nutella (Ferrero)" on the Log screen, 539 cal, ready to add. Without a server the scan screen says "Scanning needs your server". The camera preview opens and its permission prompt works.

**Not checked:** reading a real printed barcode with a real phone camera (the emulator's camera shows a test pattern, so the typed number was used), the "not in the database" and "database unreachable" screens in the app (the server answers are tested), the permission-denied screen, and the camera in poor light.

- [ ] **Update your server first** (`docker compose up -d --build`); an older server answers "not found" for every barcode
- [ ] On your phone, Log food, tap the barcode icon, allow the camera, scan a few packets (a biscuit packet, a drink, something Indian): the name and calories look right against the label
- [ ] Scan a packet with a serving size on the label: "serving" is offered as a unit next to grams
- [ ] Scan the same packet twice: one food in "Make your own food" / recent, not two
- [ ] Scan something not in the database (a loose fruit sticker): "Not in the food database", with Scan another and Make your own food
- [ ] Turn off the phone's internet and scan: a clear message, not a hang
- [ ] Deny the camera: "Allow the camera" with a way back to search; with "don't ask again", "Open phone settings"

## Typed meals (0.5.0)

**Checked on the emulator:** typing "2 rotis, dal makhani, half bowl rice" in the Log search box shows a "Your meal" card: Roti, plain · 2 rotis; Dal makhani · 1 katori; Rice, white, cooked · ½ bowl, with "Add 3 foods". The parsing, matching and weights are unit tested against the real food list.

**Not checked:** tapping "Add 3 foods" and saving the meal on a device, a unit the food lacks ("check the amount") and an unmatched word on screen.

- [ ] Type a few real meals the way you talk: the card matches what you ate; "Add N foods" puts them on the list with the right amounts, then Add to the meal saves them
- [ ] "2 tbsp ghee", "1 glass milk", "200 g chicken": the right units; a unit the food does not have shows "(check the amount)"
- [ ] A word it cannot find shows "No match for ..." in pink and does not block adding the rest
- [ ] A single food typed alone ("roti") still shows the normal search results with no meal card

## Swap an exercise (0.6.0)

- [ ] Start a workout, tap Swap on the first exercise: a sheet lists stand-ins for the same muscle with their equipment; the first ones are a different kind of equipment
- [ ] Pick one: the exercise name, picture and sets change; weights start from your last time with it (or 0 the first time); the program on Train is unchanged afterwards
- [ ] Log a set of an exercise: its Swap button is gone
- [ ] Swap, finish the workout, open it in History: it shows the exercise you actually did
- [ ] Sync to your server and restore on another phone (or after a wipe): the swapped exercise is the one that comes back

## Label entry, barcode memory and recipes (0.7.0)

**Not checked on a screen yet.** The numbers (label to per-100 g, recipe totals and servings, finding a food by barcode) are unit tested; the screens are not.

- [ ] Scan a pack the database does not know (or turn the server off): "Enter it from the label"; type the numbers per serving with the serving size; save: it lands on Log with the right calories per serving
- [ ] Scan the same pack again with the phone offline: it is added at once
- [ ] Per 100 g label, with and without a serving size
- [ ] Build a recipe: add rice and dal in grams, weigh the pot, 4 servings: "per serving" on the card matches a kitchen calculation; save and log one serving
- [ ] A recipe on a second phone after sync, and after a restore

## The full Indian catalog (0.8.0)

**Checked (by test, against the real catalog):** searches for roti, dal, paneer, chicken, egg, milk, rice, idli, dosa, banana, apple, chai, poha, curd, sambar and biryani return sensible foods in under 10 ms; seeding the 1,770 foods takes a few milliseconds; "2 idli, sambar, 1 banana" finds all three.

**Not checked on a phone.**

- [ ] First open after updating: the app reloads the food list without a visible delay
- [ ] Search the foods you actually eat: the right one is in the first few results; note the ones that are not
- [ ] A cooked dish (khichdi, rajma chawal, a sweet): the serving it offers ("1 bowl", "1 piece") looks about right for what you eat
- [ ] Raw ingredients (rice raw, dal raw) say "raw" in the name, and weigh 100 g by default

## Notifications (0.9.0)

**Not checked on a phone** (local notifications need a real device's clock and screen). The schedule itself (which days, which time, done days, swapped days) is unit tested.

- [ ] Settings, Training: pick a time a few minutes ahead: allow notifications when asked; leave the app; a "Time to train" notification arrives at that time on a training day
- [ ] Swap today's workout to another day on Train: today's reminder goes, the other day's comes
- [ ] Finish today's workout: no reminder is left for today
- [ ] Reminder set to Off: nothing arrives
- [ ] Start a workout, log a set (rest starts), lock the phone: "Rest is over" arrives about when the timer ends, with a vibration
- [ ] Skip the rest early: no alert arrives afterwards
- [ ] Deny notifications: the workout and reminders setting still work; the Settings chip explains why nothing arrives

## Export and import (0.10.0)

**Not checked on a phone** (the file picker and the share sheet are the phone's own). The parsing, merging and CSV contents are unit tested.

- [ ] Settings, Your data, Export: the share sheet opens with a .json file; save it to Files or send it to yourself
- [ ] Weight / Food / Workouts: each opens the share sheet with a .csv that opens in a spreadsheet with the right columns
- [ ] Import, Kaizen export: pick the file you just saved; the message says how many rows were read and nothing doubles up in History or the food log
- [ ] Same on a second phone (or after clearing app data and finishing onboarding): your workouts, food and weight appear
- [ ] Import, Weight CSV: pick a two-column file (Date, Weight); Progress shows the new weigh-ins; picking it again adds none
- [ ] Pick a file that is not an export (a photo, a random .json): a clear message, nothing changes

## Privacy and deleting (0.10.1)

**Not checked on a phone.** The erase, the server delete and the plain-http check are unit and API tested; the dialogs and Android screens are not.

- [ ] Settings, Your data, Delete everything: the dialog explains what goes; cancelling changes nothing
- [ ] Not connected: confirming returns to the welcome screen with nothing left (History, Food and Progress empty after setting up again)
- [ ] Connected to your server: confirming also removes your account there (the dashboard no longer lists you; your phone is signed out); a second phone is signed out
- [ ] Phone offline and connected: confirming shows "nothing was deleted" and everything is still there
- [ ] Connect to `http://192.168.x.x:8420` or a Tailscale address: a warning dialog appears first; Cancel stops. `https://` addresses show no warning
- [ ] Health Connect (Settings, Apps, Health Connect, App permissions, Kaizen, Privacy policy): opens the policy page in the browser
- [ ] Settings shows "Privacy policy" at the bottom and it opens the same page
- [ ] The app's permission list in Android settings shows only camera, notifications, and the Health Connect ones you chose


## Swiping between tabs

Checked on an Android emulator (swipes sent with adb): Today, Train and Progress in both directions, the screen following a slow drag, the tab bar staying put, nothing past either end, vertical scrolling. **Not checked** with a real finger or the day-swap drag.

- [ ] Swipe left and right with a thumb: it feels smooth, and a short flick is enough
- [ ] On Train, press and hold a day and drag it onto another to swap: the tab must not change while you drag
- [ ] A quick swipe across the week strip (no hold) changes tab
- [ ] Start the swipe at the very edge of the screen: Android's own back gesture takes over there, which is expected
- [ ] With a workout running (the pink bar above the tabs) swiping still works and the bar does not slide
- [ ] Settings, Display, "Remove animations": the tab changes with no slide

## Measurements and progress photos

- Add a photo taken with the camera and one from the gallery. Check the date under each is the day it was taken, not the day it was added.
- Add several large photos, then check the list still scrolls smoothly.
- With a server: add a measurement on the phone and check it reaches a second phone.
- Settings, Delete everything: check the photos are gone afterwards.

## iPhone and Apple Health (phase 4, step 5, in progress)

Checked on the iOS Simulator (Xcode 27.3): the app builds, launches, and opens past onboarding. The Apple Health module compiles and is in the app, the entitlement and both permission texts are in the build. **Not checked: any call to Apple Health.** Nothing could be tapped (no screen control), so the permission sheet, reading and writing have never run. Please check, on the simulator or a real iPhone:

- [ ] Settings shows an "Apple Health" section (not "Health Connect"), without the "Update with the app closed" and "Import older history" rows
- [ ] "Allow selected" opens Apple's permission sheet with the right texts; after Allow, the rows show "Allowed"
- [ ] Add steps in the Health app (simulator: Health, Browse, Activity, Steps, Add Data); open Kaizen, and Today shows the total. Add a second source's steps for the same time and check the total is not doubled
- [ ] Log a weigh-in in Kaizen: it appears in Health with Kaizen as the source. Edit it in Kaizen: Health shows one reading, not two. Delete it in Kaizen: it leaves Health
- [ ] Finish a workout in Kaizen: it appears in Health as a strength workout; a walk added in Health appears on Today with the right name
- [ ] Log a meal: calories, protein, carbs and fat appear in Health; change the meal and check Health updates instead of adding
- [ ] Deny every permission: the app does not crash and Today shows no steps (a refused read permission still shows "Allowed" in Settings, because Apple does not tell apps)
- [ ] Real iPhone only: steps that arrive while the app is closed (background delivery is not built yet, so for now they appear when the app is opened)

Lock Screen rest timer (Live Activity), checked on the simulator: the running workout and a rest countdown show on the Lock Screen, the workout clock shows in the Dynamic Island, and the countdown turns into "Rest is over" by itself while the app sleeps. Still to check on a real iPhone:

- [ ] Log a set and lock the phone: the countdown matches the app; +15 s and Skip in the app change it at once
- [ ] Finish the workout: it leaves the Lock Screen

Background: the shared job in "Syncing with the app closed" also runs on iPhone, but the simulator cannot run it, so it has never run there. Apple health data cannot be read while the iPhone is locked, so some runs will find nothing. HealthKit's own background delivery (iOS waking the app for new data) is not built.

## Your own programs

Checked on an emulator with a test server: a program built on the dashboard arrives, can be used, and a later dashboard edit reaches the phone; editing, the unsaved-changes question, switching. Still to check on a real phone:

- [ ] Build a program on your own server's dashboard: it appears under Programs on the phone after it syncs.
- [ ] After switching, the workout reminder comes on the new program's days.
- [ ] Remove the extra copies of Push / Pull / Legs: they do not come back after a sync.

## Syncing with the app closed

Checked on an emulator with a test server: with the app killed, the scheduled job started it without a screen, downloaded a weigh-in added elsewhere, read Health Connect again and scheduled the next run; opening the app afterwards showed the new weigh-in. The job was started by hand with the clock moved forward, so **the phone's own timing is not checked**, and there were no real steps to read.

- [ ] Settings, Health Connect: "Update with the app closed" is allowed
- [ ] Walk with the app closed for an hour or more, then look at your server's dashboard without opening the app: steps have gone up
- [ ] Xiaomi/Redmi: if nothing arrives, set Battery saver for Kaizen to "No restrictions" and allow Autostart; MIUI stops background work otherwise
- [ ] Battery use over a day looks normal

## Live workout: island, notification, lock screen

**Checked on a scratch Android 17 emulator (release build):** a whole workout logged from a PIN-locked screen with the app killed, ending as a finished workout with every set in the outbox; a double tap on Done logs one set; the rest buzz about on time with the app killed and alarms allowed; +1 rep and +15 s from the shade showing the same on the workout screen, and back; opening the workout from the notification with the app killed; finishing from the island; a notification swiped away staying away; Live Updates off giving an ordinary notification; both Settings rows opening the right page.

**Checked on a scratch Android 16 emulator:** Done and +15 s with the app killed, and the buzz within a second of the end of the rest. That first Android 16 has no Live Updates, so the app does not ask for them there.

**Not checked:** a real phone, Android 15 and older, how the buzz feels, a long rest in deep sleep, and anything on HyperOS. The Xiaomi island is written but has never run: Xiaomi shows it only for apps it has approved for focus notifications. Without that you get the normal notification.

**Known limits:** with "Alarms and reminders" off and the app closed, Android may deliver the buzz late. On Xiaomi, Autostart and battery limits can stop it.

- [ ] Start a workout, lock the phone and log all of it from the lock screen. Open the app: History has every set
- [ ] Log a set, swipe the app from recents during the rest: the countdown goes on, it buzzes at the end, and the buttons still work
- [ ] Press +15 s in the shade, open the workout: the same time is left
- [ ] Turn Live Updates off for Kaizen: an ordinary notification with the same buttons
- [ ] Swipe the notification away: it does not come back in this workout, and does in the next
- [ ] The island sits evenly around your camera hole, opens and closes smoothly, and hides on the workout screen
- [ ] A 3 minute rest with the screen off: the buzz is on time
