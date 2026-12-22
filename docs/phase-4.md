# Phase 4: share it

Done when: **a friend installs it from the README** (see `docs/architecture.md`, "Build plan"). Follow `CLAUDE.md`. One runnable step at a time; anything that needs a real phone goes in `docs/device-tests.md`.

1. **Notifications.** The workout reminder at the time chosen in onboarding (on training days only, following the plan including swapped days), and an alert when a rest ends with the screen off. Both are local notifications: nothing goes through the server. Meal nudges stay off. *(done: workout reminder at the chosen time, rest-over alert; both local notifications)*
2. **Export and import.** Export already writes JSON; add CSV, and import: a Kaizen export back in, and weigh-ins from CSV (the usual shape from other apps). *(done: CSV out for weight, food and workouts; import of a Kaizen export and of weigh-ins from CSV)*
3. **Body measurements and progress photos.** Waist, chest, arm and so on by date, with a trend; progress photos kept on the phone (they are files, so they do not sync through the server's record store). *(done: measurements by date with a trend, synced; photos added from the phone's files, kept on the phone only)*
4. **Public image and docs.** A guide a friend can follow: install the APK, optionally run the server with one `docker compose` file; a workflow that builds and publishes the Docker image. Publishing needs the repository and its package to be public, which is Sam's call. *(done: the image is public on Docker Hub as `ifeelsam/kaizen`, amd64 and arm64, pushed by hand (see `docs/releasing.md`); the install guide is in the README. Not done: a workflow that publishes the image, which needs a Docker Hub token stored as a repo secret)*
5. **iPhone app with Apple Health.** Same Expo codebase, a Swift HealthKit module and the Lock Screen rest timer (a Live Activity). **Built on Sam's Mac** (Xcode, the iOS Simulator and CocoaPods are installed), so no Expo account and no cloud builds are needed, and the simulator needs no Apple account. A real iPhone can run a debug build signed with a free Apple ID in Xcode (it expires after 7 days). **Needs from Sam, later:** the Apple Developer Program (99 USD a year) for TestFlight and the App Store. Apple Health with real data, background delivery and the Lock Screen rest timer can only be confirmed on a real iPhone. *(blocked, 2026-12-21: Xcode 26.2 cannot compile `expo-modules-jsi` from Expo SDK 58, which sets Swift 6 language mode and fails with "sending 'slot' risks causing data races". Forcing `SWIFT_VERSION=5` did not help. Needs a newer Xcode, 26.4 or later, which is likely what SDK 58 expects.)*
6. **Your own programs** (asked for by Sam, 2026-12-22). *(done in the app: ten built-in types, an editor, switching, removing. Not done: the same editor on the web dashboard)*

## What I will not do without asking

- Publish the repository, a public package or the APK anywhere public.
- Spend money or create accounts (Apple Developer Program, Expo).
