# Changelog

All notable changes to Kaizen. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). The app is Android only for now; each release has an APK attached on the [Releases page](../../releases).

## [Unreleased]

## [0.18.0] - 2026-12-28

### Added
- **New screens for connecting a server**, in setup and in Settings. The app checks the address, then you sign in, use an invite link, or set up a new server. You see the plan and history on the server before anything syncs.
- If the phone and the server each have a plan, you choose which one to train on. Logs from both are kept, and the other plan stays in Programs.
- **No waiting on a new phone.** Your plan opens right away and your history syncs in the background, with its progress on Today. If it is cut off, or the app is closed, it carries on by itself.
- "Paste invite" joins a server from the link you were sent.
- A sync that gets cut off can be resumed or cancelled.
- Settings has a page for your server: last sync, changes waiting to upload, a switch for automatic sync, a link to the web dashboard, and disconnect.
- "Allow all" for Health Connect.

### Fixed
- The first screen shows the Kaizen logo.

## [0.17.0] - 2026-12-28

### Changed
- **New onboarding.** Welcome, goal, training setup, your week, targets and a plan to review before you start. You see the dated workouts and their exercises as you pick days, and every choice can be edited from the last screen.
- Nutrition is optional: turn it off and setup is four steps with no weight or food questions.
- Setup no longer asks for sex, age, height or activity. Starting calories come from your weight, goal and pace, and you can type over them.
- Daily steps, kg or lb, the first workout day and a reminder at any half hour are now part of setup. Health Connect is offered once, over Today, right after it.
- "Connect my server" is on the first screen, for an existing account or an invite.

### Added
- An Upper / Lower / Upper split for 3 days a week.

### Fixed
- Choosing a first workout later in the week no longer leaves the training days before it on the plan.
- Restoring an account that uses pounds shows pounds straight away.

### Server
- The dashboard has the Kaizen logo, on its pages and in the browser tab. On a phone its menu sits under the logo instead of stacking in a column.
- **Link previews.** Sharing your server's address in a chat shows a Kaizen card. An invite link shows a ticket and who sent it, "Sam invited you to Kaizen", and so does the page it opens.
- The server now has all the program templates the app has; nine were missing.
- These need the new server image.

## [0.16.0] - 2026-12-25

### Added
- **Log your workout without opening the app (Android).** The workout notification now has three buttons: take off a rep, add a rep, Done; and during a rest −15 s, +15 s, Skip. They work from the shade and the lock screen, without unlocking and even after Android has closed the app. The last Done finishes the workout and shows its time, sets and new bests.
- **Status bar countdown** on Android 16 and newer, where the phone supports Live Updates.
- **A workout island in the app.** On phones with a centred camera hole, your sets and rest sit around it on every page. Tap it for the same three buttons.
- **A buzz when your rest is over**, with the app closed too. "Rest buzz on the second" in Settings keeps it on time.

### Changed
- Weight and reps you set on the workout screen, the island and the notification are the same numbers everywhere.
- Swiping the workout notification away keeps it away for the rest of that workout.

### Fixed
- Swapping an exercise kept the old exercise's weight in the steppers.

## [0.15.0] - 2026-12-23

### Added
- **Syncs with the app closed.** About every 15 minutes, when there is a network, the app reads new steps, weight and workouts from Health Connect, syncs with your server and updates your workout reminders. Reading health data this way needs "Update with the app closed" in Settings; until now that switch did nothing. The phone picks the exact moment and may wait longer to save battery.

## [0.14.0] - 2026-12-22

### Changed
- **Building a program from scratch moved to the web dashboard.** The app keeps the ready-made programs, editing and switching. A program built on the dashboard shows up under Programs on the phone after the next sync.

### Server
- **Programs page on the dashboard:** build a program from the exercise library, edit any of yours, or remove one. This needs the new server image; the app syncs with the old one as before.

## [0.13.0] - 2026-12-22

### Added
- **Your own programs.** Tap the program name on Train (or Program in Settings) to build one from scratch: pick your days, search the exercise library, set sets, reps and how much weight to add. Or start from any ready-made program and change it. It works with no server, and syncs to your other phones if you have one.
- **Switch program** any time. Your history, records and streak stay: past weeks count against the program you trained then. Programs you no longer want can be removed.
- **Ten program types to choose from** when you set up: Full body, Upper / Lower, Push / Pull / Legs, Body-part split, Strength A/B (5 sets of 5), Power & size, Push / Pull, Chest & back / Shoulders & arms / Legs, Torso / Limbs, and Main lifts (a day each for squat, bench, deadlift and press). The split step now lists every program that fits your days a week, with a line on what each is.

### Fixed
- The tails of letters such as g and y were cut off in large titles.

### Server
- The dashboard shows the same program as the phone when an account has more than one, and keeps past weeks as they were after a change of program.

## [0.12.2] - 2026-12-22

### Fixed
- **Your Train week could lose its days** when your account had more than one program, which happens if you set the app up again on a phone and then reconnect your server. The app now keeps using your original program, so your moved days and your history line up again. Extra programs are left alone, not deleted.

## [0.12.1] - 2026-12-22

### Fixed
- **The Train tab could crash** when a day you had moved pointed at a session that is no longer in your program (after changing programs, or a sync from another phone). Those moves are now ignored and the week follows your plan.

## [0.12.0] - 2026-12-21

### Added
- **Body measurements.** Waist, hips, chest, arm and thigh, by date, from Progress. Each shows the latest value and the change since your first, with a small chart. They sync like your weigh-ins.
- **Progress photos.** Add a photo from your phone and look back through them by date. They stay on the phone: no sync, not part of the export.

### Server
- **The server now listens on port 8420 instead of 8080** (8080 is often taken). With the compose file from this repo nothing else changes except the address: phones connected to `:8080` must reconnect to `:8420` in Settings (nothing on the phone is lost). If your own compose file maps `8080:8080` or `x:8080`, change the container side to `8420`, or set `ADDR=:8080` to keep the old port.
- **The server image is on Docker Hub** as `ifeelsam/kaizen` (Intel and ARM). `docker compose up -d` pulls it; the README has the install guide.
- The server has to be updated for this version of the app to sync (`docker compose pull && docker compose up -d`). Until then the app says the server is older and keeps your changes on the phone.

## [0.11.0] - 2026-12-20

### Added
- **Swipe between the tabs.** Swipe left or right on Today, Train and Progress to move to the next one. The screen follows your finger, gives way a little at either end, and slides to the next tab when you go far enough or flick; the tab bar stays where it is. Scrolling up and down is unaffected.

## [0.10.2] - 2026-12-18

### Fixed
- The "Workouts" button in Settings, Your data no longer wraps onto two lines.

## [0.10.1] - 2026-12-18

### Added
- **Delete my account and data.** Settings, Your data. Erases everything from this phone and, if you are connected, deletes your account on the server with all its data and every phone signed in to it. The server is asked first: if it cannot be reached, nothing is deleted anywhere. The only admin of a server that still has other members has to remove them first. Afterwards the app starts over at setup.
- **A warning before plain http.** An address that starts with http (only your home network or Tailscale are accepted) now asks you to confirm before connecting, since the password and data are not encrypted on the way.

### Changed
- Health Connect's "why does this app want my data" screen opens the privacy policy (once its address is set in `app.json`, `extra.privacyPolicyUrl`; Settings then shows a Privacy policy link to the same address).
- The app no longer asks Android for permissions it never used: drawing over other apps, biometrics and fingerprint, push messages and the launcher badge.

### Server
- New `DELETE /api/me` for the above. Rebuild the image to get it; an older server answers the new button with an error and nothing is deleted.

## [0.10.0] - 2026-12-18

### Added
- **Import.** Settings, Your data: bring a Kaizen export back in, on this phone or a new one. It merges the way sync does: anything you changed or deleted here after the export stays as it is, importing the same file twice changes nothing, and what came in is sent to your server if you use one.
- **Import weigh-ins from a CSV.** A file with a date column and a weight column (kg or lb, from the header or from your unit setting). Dates must look like 2026-12-31; lines it cannot read are counted and skipped, never guessed. Weigh-ins you already have are not added twice.
- **Export for a spreadsheet.** Weight, food and workouts as separate CSV files (food has one line per item, workouts one line per finished set).

## [0.9.0] - 2026-12-17

### Added
- **Workout reminders.** The time you chose when you set the app up (or choose now under Settings, Training) now sends a quiet notification on each training day: "Time to train", with the day's name. It follows your plan: a swapped day moves its reminder, a rest day has none, and a workout you have already done today does not remind you. The phone asks permission the first time you pick a time.
- **"Rest is over" alert.** When a rest timer ends while the screen is off or you are in another app, you get a notification with a short vibration. With the app open nothing extra is shown, as before.

## [0.8.0] - 2026-12-17

### Added
- **The full Indian food catalog.** About 1,500 more foods: 542 raw ingredients from the Indian Food Composition Tables 2017 (rice, dals, millets, vegetables, fruit, meat, fish, spices...) and 1,014 cooked dishes from the Indian Nutrient Databank (khichdi, rajma, idli, dosa, biryani, sweets...), each dish with a serving such as "1 bowl" or "1 piece". They are in the same search as before and work offline. Your own foods come first, then the hand-written everyday list, then the big tables; "Rice, white, cooked" still beats "Rice upma" for "rice".
- Typed meals know about them too: "2 idli, sambar, 1 banana" finds all three.

### Changed
- Searching for a plain name such as "chicken" prefers the food itself ("Chicken, breast, raw") over a dish named after it ("Chicken soup").

## [0.7.0] - 2026-12-17

### Added
- **Enter a food from its label.** When a scanned barcode is not in the food database (or you have no server), you can type the nutrition label in once: per 100 g or per serving, with the serving size. It is saved against that barcode, so scanning the same pack again fills it in at once, with no signal and no server.
- **Build a recipe.** On the Log screen, "Build a recipe": add ingredients and their grams, weigh the finished dish, say how many servings it makes, and it becomes a food of your own with the right numbers per 100 g of the cooked dish and a "serving" portion. The ingredients are kept with it.

### Changed
- Scanning now checks the foods saved on this phone first, so a pack you have scanned or typed in before never needs the server.
- **Update your server too** (`docker compose up -d --build`): it now speaks the newer data format (schema 8). Older apps keep working with the updated server.

## [0.6.0] - 2026-12-17

### Added
- **Swap an exercise mid-workout.** The machine is taken? On the live workout, tap **Swap** next to the set count (it shows until you log a set of that exercise) and pick a stand-in from a short list: the same main muscle, the same kind of movement, and preferably a different kind of equipment (a dumbbell version of a machine lift). The new exercise takes over every set of that slot with your last weight for it. It only changes today's workout; your program is untouched.

## [0.5.0] - 2026-12-17

### Added
- **Type a whole meal in one go.** In the Log search box, write what you ate the way you would say it ("2 rotis, dal makhani, half bowl rice", "200 g paneer and 1 katori dal") and a "Your meal" card lists each food with its amount, with one button to add them all. It understands numbers, fractions (½, 1/2, half, one and a half), units (katori, bowl, glass, cup, plate, tbsp, tsp, g, kg) and plurals. Weights come from each food's own portions, "rice" means cooked rice, and anything it cannot find or does not have that unit for is flagged instead of guessed. It works with no signal, and it does not use AI: that is a separate step that can sit behind the same box later.

## [0.4.1] - 2026-12-17

### Fixed
- **The app icon was cut off on phones.** The spiral was drawn too large for Android's icon shapes, so round and rounded icons clipped its edges. The icon (and the splash screen, the themed icon and the favicon) now use the finished spiral from the "Kaizen: icon" design, sized to sit inside Android's safe area, so it shows whole on a circle, a squircle or a rounded square.

## [0.4.0] - 2026-12-17

### Added
- **Scan a barcode** on the Log screen (the barcode icon in the search bar). Point the camera at packaged food and its calories and macros are filled in, ready to add. Or type the number under the camera if the barcode is worn. The lookup goes through your own server, which asks the Open Food Facts database and remembers the answer, so your phone never contacts a food database itself and a product is only looked up once. Scanning needs a connected server; without one the screen says so and sends you back to search. Scanned foods are saved as your own foods, so they work offline afterwards. If a product is not in the database, or lists no calories, you are offered "Make your own food". **Update your server too** (`docker compose up -d --build`) so it knows about barcodes.

## [0.3.0] - 2026-12-17

### Added
- **What you really burn** on Progress. After about three weeks of weighing in and two weeks of logged food, Progress works out your real daily calories from what you ate and how your trend weight moved (losing weight on 2,000 kcal a day means you burn more than 2,000). It never changes anything by itself: when your target is 100 kcal or more away from what would keep your pace, it offers "Change to N", or "Not now" (which stays dismissed until the suggestion changes). A day with hardly any food logged is treated as not logged, not as a fast.

## [0.2.5] - 2026-12-16

### Fixed
- The back arrows, the + and − buttons (workout, food log, number fields), the month arrows on History and the minimize arrow on the workout, and the ✕ close buttons (Log food, Weigh in, Make your own food) and the clear-search ✕ are now drawn instead of typed, so they sit exactly in the middle of their buttons. Before, they hung a little low.

## [0.2.4] - 2026-12-16

### Added
- **A "workout running" notification** (Android). When you leave the app during a workout, a quiet notification shows the exercise and set with a clock that keeps ticking, and during a rest it switches to "Resting" with the time left counting down and what comes next. It goes away when you come back to the app or finish the workout. Android 13 and newer asks once for permission to show it; the workout works the same if you say no.

## [0.2.3] - 2026-12-16

### Changed
- **Today follows your workout**, following the new "workout states" design. Before this, Today only knew the plan and never noticed a workout that was running.
  - While a workout runs, the Start card moves to the time you started: a pulsing pink dot, "In progress" with the clock (or "Resting" with the time left), the exercise you are on, a bar per exercise and a Resume button.
  - The bar at the bottom, on every tab, becomes the workout bar: a ring with the exercise photo (or the rest countdown), the exercise and set, and a lime + for logging food. The Train tab turns pink with a dot.
  - When you finish, the card becomes a summary (time range, minutes, sets, records) that opens the results, and the Log food / Weigh in buttons come back.
- Only one workout runs at a time. Starting another asks whether to finish or discard the current one (before, it was finished for you without asking, or the wrong day was resumed).
- A workout left open for more than 3 hours with nothing logged asks "Finish or discard?" the next time you open Today.

### Fixed
- The same walk showing twice on Today (Health Connect can report one walk from two sources): workouts of the same kind that overlap by more than 80% are now shown once, keeping the one with more detail.

## [0.2.2] - 2026-12-15

### Changed
- Exercises the design has no photo for (for example Barbell Shoulder Press and Barbell Curl) now show the exercise library's photo under a dark veil, instead of an empty icon. The photo downloads the first time you see the exercise and is then kept on the phone; until then, or with no signal, you see the dumbbell icon. The design's own photos still come first wherever there is one.

## [0.2.1] - 2026-12-15

### Fixed
- Exercise photos now use the photos from the design (dark gym, lime accents) instead of stock photos from the exercise library. They are inside the app, so they show with no signal and nothing is downloaded. Photos exist for bench press, lat pulldown, seated cable row, triceps pushdown, dumbbell shoulder press, barbell squat, dumbbell bicep curl, Romanian deadlift, leg extension and calf raise; the guide cycles through the alternate shots where there are several. An exercise without a photo yet (for example Barbell Shoulder Press and Barbell Curl) shows a dumbbell icon.

## [0.2.0] - 2026-12-15

### Added
- **Swipe down to minimize the live workout.** Drag the workout down from the top of the page (or tap the ⌄ button) and the app shows behind it. The workout keeps running: its clock, the rest timer and every logged set are kept.
- **A "workout running" bar** above the tab bar while a workout is minimized, with its name and time. Tap it to jump back in.
- **Exercise pictures** in the workout preview, the live workout (a picture card under the exercise name) and the "Next" card. (0.2.0 used stock photos from the free exercise library; 0.2.1 replaced them with the design's own.)
- **Exercise guide**: tap the picture card or a preview row for the photos, the muscles worked, step-by-step instructions, and your own history with the exercise (best set, change since your first workout, the last sessions).
- **A server of your own** (optional). Run one Docker container and sync between phones, keep a backup, and restore a new phone by signing in:
  - Accounts, a sign-in per phone that you can revoke, and single-use invite links for family and friends.
  - Sync that works offline and settles conflicts the same way on every phone (the newest edit wins, a delete beats an edit).
  - Nightly backups with a `restore` command, and a health check for Docker.
  - A web dashboard with your history, streaks and records, and member management for the admin.
  - In the app: Settings, Connect a server, or choose "My server" when you first open it.

### Changed
- The live workout screen is more compact, following the updated design.
- Workout preview rows show a 64 px exercise picture with the number as a small badge.
- Requests to the server give up after 20 seconds instead of waiting forever.

### Fixed
- Text fields hidden behind the keyboard in onboarding, Settings, Log food and Make your own food. The screen now lifts above the keyboard and scrolls the field you tapped into view.
- A server on your home network looking "unreachable" when Android's nearby-devices permission was declined: the message now says what to allow.
- Pressing Go/Enter in the password field signs in.

## [0.1.1] - 2026-12-15

### Fixed
- Text fields hidden behind the keyboard (first version of the fix).

## [0.1.0] - 2026-12-15

First installable build.

### Added
- Onboarding with targets worked out from your body and goal, and a program picked from ten templates.
- Train: a weekly plan you can swap and shift, and a live workout with a rest timer that survives closing the app. Finished workouts can be reopened and edited.
- Food log with a starter list of everyday and Indian foods, portions such as katori and roti, and your own foods.
- Today, Progress and History: rings for calories, protein and steps, weight trend, weekly streak, records.
- Health Connect: reads steps, weight and outside workouts; writes your workouts, meals and weigh-ins.
- Settings with targets, units (kg or lb), default rest time and a JSON export of all your data.
