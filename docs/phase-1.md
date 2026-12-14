# Phase 1 prompt: phone only

Paste this into Claude Code from the repo root.

---

Build phase 1 of the plan in `docs/architecture.md`: a complete app on one Android phone, with no server. Follow `CLAUDE.md` and `design/README.md`. Phase 1 is done when Sam can use it daily for two weeks: log workouts and meals, see his rings and progress, and keep Health Connect in step.

Before writing code, read the architecture doc, the design README and the screen files in `design/screens/`. Then reply with a short plan: the order of steps, the SQLite schema, and any questions. Wait for my answer before starting.

Build in this order, and stop for me to try it on my phone after each step:

1. **Scaffold.** A pnpm workspace with `apps/mobile` (Expo Router, development build, TypeScript strict) and `packages/stats`. Three tabs: Today, Train, Progress. Add the design tokens and the font.
2. **Local database.** SQLite with migrations, the synced-row columns (UUIDv7 id, `updated_at`, `deleted`, `seq`) and an outbox table. Tables for profile and targets, the program and weekly schedule, sessions and sets, meals and food items, custom foods, weigh-ins and daily steps.
3. **Seed data.**
   - Exercises from free-exercise-db (public domain) with an import script in `data/`. Ship the text in the app; load images on first view.
   - Program templates as versioned JSON for 2 to 6 days a week, as in the program picker table.
   - A starter food list of a few hundred common Indian and everyday foods with portion units (katori, roti, bowl). The full catalog and server search arrive in later phases.
4. **Onboarding.** The steps listed in the doc, without sign-in (that comes with the server). "Where your data lives" offers only "this phone" for now, with "connect a server" shown as coming later. Compute targets with Mifflin–St Jeor times an activity level, and make every number editable.
5. **Train.** The week strip with drag and tap to swap days, rest days included; the selected-day card; the "Plans changed?" fixes (swap with the next day, rest today and shift the week, a 30-minute version); a toast with Undo.
6. **Workout flow.** Preview, then the live workout: steppers, set chips, the bottom dock with workout time, sets done and the rest timer (−15 s, +15 s, Start and Skip; a default rest length in Settings, separate from the current rest). Then the Done screen with records and skipped exercises. A running workout survives the app being closed.
7. **Food log.** Search the starter list, recent and favourite foods, custom foods, portion steppers and the ring preview before and after. Leave a clear seam for AI parsing in phase 3.
8. **Stats package.** Workout streak (weekly, so rest and swapped days never break it), personal records, sets per muscle per week, trend weight and logging consistency. Tests first.
9. **Today and Progress.** Rings, the "Your day" timeline, the trend chart, the 7 day rings and the History calendar, all from `packages/stats`.
10. **Health Connect.** A Kotlin Expo module. Read steps, weight and outside workouts with one Changes token per type; write workouts, meals and weigh-ins with `clientRecordId` and `clientRecordVersion`; skip our own records when reading; handle an expired token by re-reading 30 days. Ask permissions per type, plus background and history reads.
11. **Settings.** Targets, default rest time, units, and an export of all data as JSON.

Keep a running `docs/device-tests.md` of what I need to check on the phone.
