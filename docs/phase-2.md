# Phase 2: the server

Done when: **a wiped phone restores fully** from the server (see `docs/architecture.md`, "Build plan"). Follow `CLAUDE.md`. Build in this order, one runnable step at a time, tests first for the sync code:

1. **Skeleton.** Go module, config from environment variables, SQLite with embedded SQL migrations, the OpenAPI file with the generators wired up, a health endpoint, the Dockerfile. *(done)*
2. **Accounts.** First-run admin setup, login, one long-lived token per phone (stored hashed), device list and revoke, single-use invites that expire after 7 days. *(done)*
3. **Sync.** Push (upsert by id, newest `updated_at` wins, a delete beats an edit, stamp `seq`) and pull (rows above a cursor, pages of 500). Schema-version check. Tests first. *(done)*
4. **App sync engine.** In `apps/mobile`: connect to a server (Settings and the onboarding "where your data lives" choice), drain the outbox, apply pulled rows, on open / 2 s after a save / every 15 min. Tests first. *(done; "network came back" is a 60 s retry after a failure, and the 15 min background run needs a native background task, see below)*
5. **Catalogs.** Serve exercises, program templates and foods (embedded from `data/`), with food search on the server. *(done; the app still uses its own bundled copy, the server endpoints are there for phase 3's server-side food search and for updating templates without an app release)*
6. **Backups and restore.** Nightly SQLite backup under `/data/backups`; a new phone signs in and pulls everything. *(done)*
7. **Web dashboard.** `apps/web`, built to static files and embedded in the binary: first-run setup, history, streaks and records (reusing `packages/stats`), users and invites for the admin. *(done)*
8. **Image and compose.** Multi-arch Docker image, the compose example, and the end-to-end test: wipe the phone, sign in, everything is back. *(done)*

## Decisions made while planning

- **The server stores synced rows as records, not as one typed table per app table.** A record is `(user, table, id, seq, updated_at, deleted, data JSON)`. The server never derives numbers from rows (the dashboard does that with `packages/stats`), so typed tables would only mean 14 copies of the same queries and a server migration for every app migration. The contract still names every table and validates it; unknown tables and bad ids are refused. sqlc is used for the server's own tables (users, devices, invites, records, backups).
- **Generators run from a separate module** (`server/tools`, via `go tool -modfile=tools/go.mod`) so their dependencies stay out of the server's. Run `server/gen.sh` after changing `api/openapi.yaml` or the SQL; generated files are committed.
- **One writer.** The SQLite pool is limited to one connection. Fine for one household; Postgres is the later answer if an install outgrows it.

## Sync rules as built (server side)

- A batch is applied whole or not at all. Pushing the same batch again changes nothing (same `seq` back, `applied: false`).
- Per row, `internal/sync.Merge`: a delete beats any edit and a deleted row is never revived; otherwise the newest `updated_at` wins; an exact tie keeps the stored row. The app must apply pulled rows with the same rule.
- `seq` counts up per user, so each person has their own cursor. A row that loses is not given a new `seq`; the push reply says `applied: false` with the winner's `seq`, and the winner reaches the phone on its next pull.
- A record dated more than a day ahead of the server clock is refused (422 `clock_ahead`), so one wrong phone clock cannot make a row unbeatable.
- Schema versions: the server accepts app schema 7 (`MinSchemaVersion`) up to `SchemaVersion`. Older gets 426 `app_too_old`, newer 426 `server_too_old`. Raise `SchemaVersion` in `internal/api/server.go` together with an app migration that adds a synced table.

## Sync rules as built (app side)

- `apps/mobile/src/sync/`: `merge.ts` (same rule as the server, both tested against `api/merge-cases.json`), `apply.ts` (rows from the server, no outbox entry), `engine.ts` (push the outbox, then pull pages), `http.ts` and `account.ts` (the generated client), `runtime.ts` (when it runs), `preview.ts` (what an account holds, before connecting; the pages it read are used again by the first sync). On a new phone `openAccount` saves the plan first and the history follows in the background; health sync waits for it, because an early import would duplicate rows still on the server. The connect screens are in `src/onboarding/Server.tsx`.
- Pulled rows are applied with foreign keys off (a set can arrive before its session) and a page and the cursor move together in one transaction.
- **One live row per slot.** Two phones can each create a row for the same day (`schedule_overrides`, `daily_steps`), food (`food_favourites`) or the profile. Newest wins (ties: larger id), and the loser becomes a tombstone that is sent to the server, so every phone ends with the same row.
- **Connecting** (`connectAccount`) forgets the pull position and queues every local row, so data made before connecting goes up and the server's data comes down. **Signing out** only stops syncing; nothing is deleted from the phone.
- The token lives in secure storage (Android Keystore), not in SQLite or the JSON export. Plain `http://` is only accepted for localhost, private ranges, Tailscale (100.64/10, `.ts.net`) and bare LAN names; anything else must be `https://`.
- **Seams left for later:** a background sync with the app closed (needs `expo-background-task`, a native module; the engine entry point is `runServerSync`), and syncing when the network returns (`expo-network` listener; today a failed sync retries after 60 s while the app is open).
- **Known gap:** after restoring a phone, the Health Connect side starts empty (`health_links` is phone-only). Meals, weigh-ins and workouts we wrote are safe (Health Connect de-duplicates by our UUID), but activities and weigh-ins that were *read from* other apps may be read in a second time with new ids. A fix would store the Health Connect record id on those rows; decide before phase 4.

## Backups

- A snapshot is taken with `VACUUM INTO` (consistent while the server is running), written under a temporary name, checked (`integrity_check` and the migrations table) and only then renamed to `fitness-YYYYMMDD-HHMMSS.db` (UTC). The newest `BACKUP_KEEP` (default 14) are kept; only files with that name pattern are ever deleted.
- Settings (environment): `BACKUP_HOUR` (0 to 23 in the server's time zone, default 3, or `off`), `BACKUP_KEEP`, `BACKUP_DIR` (default `/data/backups`, point it at another disk or a NAS mount for real protection: a backup on the same disk does not survive the disk).
- `fitness backup` makes one now (works while the server runs: `docker exec <container> /fitness backup`). `fitness restore FILE` replaces the database; **stop the server first**. The replaced database and its `-wal`/`-shm` files are kept beside it as `fitness.db.before-restore-<time>`.
- A backup holds every member's data and the password hashes, so treat the folder like the database itself.

## Web dashboard (apps/web)

- React + Vite, built to static files. `pnpm --filter @fitness/web embed` builds it and copies it into `server/internal/web/dist`, which the Go binary embeds (the copy is not committed; a server built without it shows a page saying so, and the API still works). Served at the root of its own address, because invite links are `/invite/<token>`.
- It signs in with the same account and API as the phone (as a device named "Web dashboard", revocable on the Account page), pulls the person's own rows (`observe=true`, so it does not count as a phone syncing) and works everything out in the browser from `packages/stats`. `src/model.ts` maps rows to a model (dropping deleted rows and orphans) and `src/derive.ts` holds the numbers; both are unit tested, including a later workout not affecting an earlier day's records.
- Pages: History (month calendar, a day's workouts with sets, volume and records, meals, weigh-in), Streaks (current and best weekly streak, workouts per week, personal records), Account (your devices), People (admin only: members and when each last synced, invites, remove a member). The admin cannot see anyone else's data: the API only returns a person their own rows.
- The sign-in token is kept in the browser's local storage. Pages are served with a strict Content-Security-Policy (no outside scripts, no framing) and `Referrer-Policy: no-referrer` so an invite token in the address is never sent on to another site.

## Running it

```
docker compose up -d --build      # from the repo root; builds the dashboard and the server into one image
```

Open `http://<host>:8420`, create the admin, then connect the phone to the same address (Settings, Connect a server). `PUBLIC_URL` in `docker-compose.yml` is what invite links are built from. One volume, one port; the server speaks plain HTTP, so put it behind your reverse proxy for https or reach it over Tailscale (the app refuses plain http except on a home-network or Tailscale address).

The pnpm version is pinned in the root `package.json` (`packageManager`): without it a container's corepack fetches the newest pnpm, which rejects this lockfile.
