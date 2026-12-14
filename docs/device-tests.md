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
