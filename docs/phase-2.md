# Phase 2: the server

Done when: **a wiped phone restores fully** from the server (see `docs/architecture.md`, "Build plan"). Follow `CLAUDE.md`. Build in this order, one runnable step at a time, tests first for the sync code:

1. **Skeleton.** Go module, config from environment variables, SQLite with embedded SQL migrations, the OpenAPI file with the generators wired up, a health endpoint, the Dockerfile. *(done)*
2. **Accounts.** First-run admin setup, login, one long-lived token per phone (stored hashed), device list and revoke, single-use invites that expire after 7 days. *(done)*
3. **Sync.** Push (upsert by id, newest `updated_at` wins, a delete beats an edit, stamp `seq`) and pull (rows above a cursor, pages of 500). Schema-version check. Tests first. *(done)*
4. **App sync engine.** In `apps/mobile`: connect to a server (Settings and the onboarding "where your data lives" choice), drain the outbox, apply pulled rows, on open / 2 s after a save / network back / every 15 min. Tests first.
5. **Catalogs.** Serve exercises, program templates and foods (embedded from `data/`), with food search on the server.
6. **Backups and restore.** Nightly SQLite backup under `/data/backups`; a new phone signs in and pulls everything.
7. **Web dashboard.** `apps/web`, built to static files and embedded in the binary: first-run setup, history, streaks and records (reusing `packages/stats`), users and invites for the admin.
8. **Image and compose.** Multi-arch Docker image, the compose example, and the end-to-end test: wipe the phone, sign in, everything is back.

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
