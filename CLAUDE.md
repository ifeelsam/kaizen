# Fitness app

A self-hostable fitness and nutrition tracker: an Expo phone app that works offline, plus an optional Go server in one Docker image. The full plan is in `docs/architecture.md`, and the look is in `design/README.md`. Read both before starting a phase, and re-read the section for any part you touch.

## Stack

- **App:** Expo (React Native, TypeScript) with Expo Router. Use a development build, not Expo Go, because the app has native modules.
- **Local data:** `expo-sqlite`, with versioned migrations.
- **Health:** a Kotlin Expo module for Health Connect. A Swift module for Apple Health comes in phase 4.
- **Stats:** `packages/stats`, pure TypeScript with no React or database imports, so the web dashboard can reuse it.
- **Server (phase 2):** Go with the standard library HTTP server, `sqlc`, pure-Go SQLite (`modernc.org/sqlite`, no cgo) and SQL migrations.
- **Contract:** `api/openapi.yaml` is the source of truth for the API. Generate the Go handlers and the TypeScript client from it. Never hand-edit generated code.
- **Web dashboard (phase 2):** TypeScript, built to static files and embedded in the Go binary.

## Repo layout

```
apps/mobile/        Expo app
apps/web/           web dashboard (phase 2)
packages/stats/     streaks, records, trend weight, weekly volume
packages/api/       generated TypeScript client (phase 2)
server/             Go server (phase 2)
api/openapi.yaml    API contract (phase 2)
data/               seed data: exercises, program templates, starter foods
docs/               architecture and phase prompts
design/             design B mockups and tokens
```

## Rules that always hold

- **Local-first.** Every screen reads and writes local SQLite. Nothing in the UI waits on the network.
- **Synced rows** have a UUIDv7 id made on the device, `updated_at`, `deleted` (soft delete, never a hard delete) and a nullable `seq`. Add these from phase 1, even before the server exists, and record every write in an outbox table.
- **Derived numbers are never stored or synced.** Streaks, records, weekly sets per muscle, trend weight and adaptive targets are pure functions in `packages/stats` over the logs.
- **Health writes are idempotent.** Use our UUID as `clientRecordId` and a version number as `clientRecordVersion`, store the Health Connect id we get back, and skip records whose data origin is this app when reading.
- **Units:** store kilograms, grams, kcal and seconds. Convert only for display.
- **Tests:** `packages/stats` and the sync code need unit tests for every rule, including edge cases (a swapped day, a rest day, a deleted set, a set edited a week later). Write the tests first for those two areas.
- **Design:** use the tokens in `design/README.md`. Original assets only: no Built With Science branding, likeness, lessons or illustrations.
- **Secrets:** no keys in code or in the repo. The server reads them from environment variables.
- **Scope:** build only the current phase. If something from a later phase is needed, leave a clear seam (an interface, a TODO with the phase number) instead of building it.

## Working style

- Work in small steps that each end in something runnable, and commit after each one.
- When the plan is unclear or two parts of it disagree, ask before choosing.
- Anything that needs a real phone (Health Connect, background work, the rest timer with the screen off) goes on a test list for Sam in `docs/device-tests.md`. Say plainly what you could not check.
