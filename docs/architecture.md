# Fitness app: self-hosted architecture

Exported from the Claude Doc on Dec 14, 2026. The doc is the source of truth; re-export when it changes.

The app is local-first: the phone keeps a full copy of your data and works with no signal, and a self-hosted server in one Docker image keeps everything safe and in sync across devices.

## Decisions

- **The phone works offline.** Every screen reads and writes a local SQLite database. Logging a set mid-workout never waits on the network.
- **The server is home base, not a dependency.** It stores every log, serves the food, exercise and program catalogs, and is what you restore from on a new phone. The app can also run with no server and connect to one later.
- **One Docker image.** One Go binary carries the API, sync, web dashboard and reference data. SQLite on a mounted volume; Postgres later if a big install needs it.
- **Only the phone can talk to Health Connect or Apple Health.** Neither has a cloud API, so the phone is the bridge in both directions: it reads steps, weight and outside workouts in, and writes your workouts, meals and weigh-ins out.
- **Streaks, history and records are calculated, not stored.** They are derived from the logs by the app and the web dashboard, so they can never drift or double count.
- **Catalogs live on the server, your data lives everywhere.** Big reference data (thousands of foods) stays on the server and is searched there; what you use often is cached on the phone.

## Big picture

```
 PHONE (Expo app, Android first, iPhone later)            SERVER (one Docker image, Go)
 ┌──────────────────────────────────────────┐            ┌──────────────────────────────────┐
 │ Screens: Today · Train · Progress        │            │ REST API (OpenAPI contract)       │
 │        │ read/write                      │  HTTPS     │ Sync: push, stamp seq, pull       │
 │ Local SQLite (full copy of your data)    │◄──────────►│ Accounts, invites, device tokens  │
 │        │ outbox                          │  push/pull │ Catalogs: foods, exercises,       │
 │ Sync engine (TypeScript)                 │            │   program templates               │
 │ Stats package (TypeScript, derived)      │            │ AI meal parsing (4 providers)     │
 │ Health bridge (native module)            │            │ Web dashboard (static, embedded)  │
 └────────┬─────────────────────────────────┘            │ SQLite + photos + backups in /data│
          │ read steps, weight, outside workouts          └──────────────────────────────────┘
          │ write workouts, meals, weigh-ins
 ┌────────▼─────────────────────────────────┐
 │ Health Connect (Android) / Apple Health  │  on-device only, no cloud API
 └──────────────────────────────────────────┘
```

Everything you log is written to the phone's database first. The sync engine carries it to the server, and the Health Connect bridge carries it to and from Android's health store.

## What lives where

Your own records sync both ways and exist on both sides; big catalogs stay on the server; derived numbers are recomputed and never synced.

| Data | Source of truth | Phone keeps | Server keeps |
| --- | --- | --- | --- |
| Workout logs (sessions, sets, kg, reps, effort) | Synced, written on the phone | Everything | Everything |
| Food logs (meals, items, portions) | Synced, written on the phone | Everything | Everything |
| Weekly schedule (swaps, shifts, short versions) | Synced | Everything | Everything |
| Profile, goal, targets, settings | Synced | Everything | Everything |
| Custom foods, recipes, custom exercises | Synced | Everything | Everything |
| Weight, steps, body measurements | Synced, mostly from Health Connect | Everything | Everything |
| Progress photos | Phone (decided in phase 4) | Everything | Nothing |
| Exercise library | Server catalog | Full copy (small), images on demand | Full library plus your custom ones |
| Program templates (splits) | Server catalog | Your active program | All templates, versioned |
| Food catalog | Server catalog | Recent, favourite and custom foods | Full searchable catalog |
| Streaks, records, weekly volume, trend weight | Derived from logs | Computed locally | Computed by the web dashboard |
| Health Connect tokens and record ids | Phone only | Yes | No |
| Login, devices, server address | Server | Device token in secure storage | Users and device list |

Rule of thumb: if you typed it or a sensor measured it, it syncs. If it can be recalculated from what syncs, it does not.

## Sync model

A simple push and pull with a server cursor covers this app, because almost everything is one person's append-mostly log.

**Every synced row carries:** a UUIDv7 made on the device (time-ordered, so no server round trip to create one), `updated_at`, `deleted` (a tombstone, never a hard delete) and the server's `seq` once accepted.

**One sync round:**

1. **Push.** The phone sends every row in its outbox (changed since the last push) in one batch. The server upserts by UUID, so sending the same batch twice is harmless.
2. **Stamp.** The server gives each accepted row the next number in a single counter, `seq`.
3. **Pull.** The phone asks for every row with `seq` above its cursor, in pages of 500, and saves the new cursor.
4. **Recompute.** Streaks, records and weekly totals are rebuilt locally for the affected days.

**Conflicts:** the newest `updated_at` wins per row, and a delete beats an edit. Real conflicts are rare: two devices would have to edit the same set or meal before syncing.

**When it runs:** on app open, 2 seconds after a workout or meal is saved, when the network comes back, and every 15 minutes in the background.

**Versions:** the app sends its schema version with each sync. The server accepts a range and tells an older app to update instead of corrupting data.

Off-the-shelf sync engines exist, but each adds a second service to the Docker setup. This data is simple enough that a small sync module, written in TypeScript for the app and in Go for the server against the same contract, is less to maintain.

## Health Connect sync

Health Connect is an on-device store with no cloud API, so the phone moves data between it and the server, and the server never talks to it directly.

| Data | Direction | Health Connect record | Notes |
| --- | --- | --- | --- |
| Steps | Into the app | Steps | Kept as daily totals, not minute by minute |
| Weight, body fat | Both ways | Weight, Body fat | Smart scale readings in; manual weigh-ins out |
| Walks, runs, other workouts | Into the app | Exercise session | Shows as activity on Train and Today |
| Your strength workouts | Out of the app | Exercise session | Title, start, end, type strength training |
| Meals | Out of the app | Nutrition | Calories and macros per meal |

**Reading changes in:** the phone keeps one Changes token per data type and asks for what changed since last time. [Google advises separate tokens per type](https://developer.android.com/health-and-fitness/health-connect/sync-data) so that one revoked permission does not break the rest. An unused token expires within 30 days; then the app re-reads the last 30 days and drops duplicates by record id.

**Writing out:** every record written carries our UUID as `clientRecordId` and our version as `clientRecordVersion`. Health Connect then overwrites instead of duplicating when the same workout or meal is written again. The phone stores the Health Connect id it gets back, because deletions coming the other way only carry that id.

**No echoes:** when reading changes, the app skips records whose data origin is the app itself, so its own workouts never come back as "outside" workouts.

**Server to Health Connect:** a meal logged on your other phone reaches this one on the next pull, and the phone writes it out with the same `clientRecordId`. Writing it twice is harmless.

**Permissions asked at onboarding:**

- Read and write for each type above, asked per type so you can say no to some.
- Background reads, so steps and weight update every 15 minutes with the app closed. Without it, sync runs only when the app is open.
- History reads, to import more than the default 30 days of past data on first setup. [Both are newer permissions the user must grant](https://android-developers.googleblog.com/2025/03/health-connect-jetpack-sdk-now-in-beta.html).

## iPhone app and Apple Health

The iPhone app is the same Expo codebase; only the health bridge and a few platform features change, and Apple Health has a match for every Health Connect building block used above.

| Job | Android: Health Connect | iPhone: Apple Health |
| --- | --- | --- |
| Read only what changed | A Changes token per data type | An [anchored object query](https://developer.apple.com/documentation/healthkit/hkanchoredobjectquery), which returns samples saved and deleted since a stored anchor |
| Wake up with the app closed | The background reads permission | An observer query with [background delivery](<https://developer.apple.com/tutorials/data/documentation/healthkit/hkhealthstore/enablebackgrounddelivery(for:frequency:withcompletion:)>), which needs a background-delivery entitlement on iOS 15 and later |
| Write without duplicates | `clientRecordId` and `clientRecordVersion` | [Sync identifier and sync version](https://developer.apple.com/documentation/healthkit/hkmetadatakeysyncversion) metadata: a sample with a higher version replaces the matching old one |
| Skip the app's own writes | Data origin is this app | Sample source is this app |

**Deletions need the observer.** Apple keeps records of deleted samples only for a while, so the app must register for background delivery to [catch every deletion](https://developer.apple.com/documentation/healthkit/hkdeletedobject) before they are cleared.

**Other iPhone work:**

- **Rest timer on the Lock Screen** as a Live Activity; Android shows the same timer as an ongoing notification.
- **Builds:** Expo's cloud build service produces the iPhone app, so day-to-day work does not need a Mac.
- **Distribution:** TestFlight and the App Store need the [Apple Developer Program, 99 USD a year](https://developer.apple.com/programs/enroll/). Everyone installs the same public app and types in their own server address, exactly as on Android.

**One app, with native pieces:** the iPhone app stays in the shared Expo codebase, and the two Apple-only parts are small Swift modules inside it, written with the Expo Modules API: background Health sync (observer query, anchors and writes) and the Lock Screen rest timer. Android's Health Connect bridge is a Kotlin module in the same way.

A separate Swift app would make those two parts easier, but every screen, the local database and the sync engine would exist twice, and the TypeScript stats package would need a Swift copy. Design B is fully custom, so a native app would not look more at home. If one ever makes sense, the OpenAPI spec generates a Swift client and the server does not change.

## Server and Docker image

One container, one volume, one port: a Go server and a TypeScript app that share one API contract, not code.

**Stack**

- **App:** Expo (React Native), local SQLite, a native module for Health Connect.
- **Server:** Go, as one static binary: the standard library's HTTP server, sqlc for type-checked SQL and a pure-Go SQLite driver, so it cross-builds for ARM with no C toolchain. An OpenAPI file and the SQL migrations are the contract: the Go handlers and the app's TypeScript types are both generated from them, so the two sides cannot drift.
- **Web dashboard:** a small TypeScript web app, built to static files and embedded in the Go binary, for streaks, history and managing users. It only shows data; meals and workouts are logged on the phone.
- **Image:** the Go binary on a minimal base image, built for amd64 and arm64, so it runs on an ARM cloud box or a Raspberry Pi as well as a normal PC. One tag serves both: your x86 machine and an ARM VPS pull the same image name, and Docker picks the matching build.

**Why Go, not Rust:** the server mostly waits on SQLite, the network and AI providers, so Rust's speed buys little. Go compiles in seconds and builds for ARM from an x86 laptop with one setting. The contract is the OpenAPI spec and the SQL migrations, so a Rust server (axum and sqlx) could replace this one later without changing the app.

**What is inside the image**

| Part | Job |
| --- | --- |
| API | Login, sync push and pull, food search, catalogs, photos, export |
| Web dashboard | First-run setup, users and invites, streaks and history |
| Seed data | Exercise library, food catalog, program templates, loaded on first start and on upgrades |
| Jobs | Nightly backup and catalog updates, inside the same binary |

**Storage:** everything lives under `/data`: the database file, `photos/` and `backups/`. Postgres can come later if a big install needs it; with sqlc each database needs its own copy of the queries.

**Accounts:** the first visit to the dashboard creates the admin. The admin invites family or friends by link. Each phone signs in once and gets its own long-lived token, which can be revoked from the dashboard. Optional sign-in through your own identity provider (OIDC) for people who already run one.

**Web dashboard**

| Page | Who sees it | What is there |
| --- | --- | --- |
| History | Everyone, their own data | Month calendar of workouts and meals; open a day for its sets, records and totals |
| Streaks | Everyone, their own data | Current and best streak, workouts per week, personal records |
| Users | Admin only | Invite by a single-use link that expires after 7 days; see each member's last sync; remove a member and sign out their phones |

The web never logs anything. Server settings such as the AI provider and the backup schedule live in the compose file, not on a page. The admin manages accounts only and cannot see anyone else's meals, weight or photos.

**Network:** the server speaks plain HTTP inside Docker. Put it behind your reverse proxy for HTTPS, or reach it over Tailscale. The app refuses plain HTTP except on a local or Tailscale address.

**AI meal parsing:** built in, and off until you pick a provider in the compose file. The Go server has two adapters: one for the OpenAI-style chat API, which covers ChatGPT, Grok and Ollama, and one for Claude's own API.

| Provider | `AI_PROVIDER` | Where your meals go | Setup |
| --- | --- | --- | --- |
| Ollama | `ollama` | Stay on your network | Set `AI_BASE_URL` to the Ollama address; use a vision model for photo logging |
| Claude | `anthropic` | Anthropic | Paste an API key |
| ChatGPT | `openai` | OpenAI | Paste an API key |
| Grok | `xai` | xAI | Paste an API key; same request format as ChatGPT |

Every provider is asked for JSON that matches one schema (food, amount, unit) through its own structured-output mode, so the reply always parses: [Ollama](https://docs.ollama.com/capabilities/structured-outputs), [Claude](https://platform.claude.com/docs/en/build-with-claude/structured-outputs), [Grok](https://docs.x.ai/developers/model-capabilities/text/structured-outputs). `AI_MODEL` picks the model, and any other OpenAI-style service (OpenRouter, LM Studio) works as `openai` with its own `AI_BASE_URL`. The key stays on the server and never reaches a phone. Typed meals, spoken meals and meal photos all take the same path. With no provider set, logging falls back to search and recent foods.

```yaml
services:
  fitness:
    image: ifeelsam/kaizen:latest
    ports:
      - "8420:8420"
    volumes:
      - ./data:/data
    environment:
      PUBLIC_URL: https://fit.example.com
      # DB_PATH: /data/fitness.db
      # AI_PROVIDER: ollama   # or anthropic, openai, xai
      # AI_MODEL: qwen2.5vl
      # AI_BASE_URL: http://ollama:11434/v1
      # AI_API_KEY: change-me   # not needed for ollama
    restart: unless-stopped
```

The image is on Docker Hub, built for amd64 and arm64.

## Food, exercise and program data

Foods are searched on the server and cached on the phone; exercises and programs are small enough to ship whole to the phone.

### Foods

- **Indian home food:** the [Indian Nutrient Databank](https://pmc.ncbi.nlm.nih.gov/articles/PMC11277795) is built on the national IFCT 2017 tables and adds cooked dishes, [1,095 raw items and 1,014 recipes in total](https://www.news-medical.net/news/20240616/New-open-access-resource-reveals-nutrient-content-of-Indian-foods.aspx). That covers roti, dal and rajma chawal, which most Western databases miss. It is described as open access, and for your own server it ships inside the image. If the image is ever published for other people, the server downloads it on first start instead.
- **Packaged foods:** barcode lookup through Open Food Facts, called and cached by the server so the phone never depends on a third party.
- **Portions:** a table maps everyday units to grams per food (1 katori dal, 1 roti, half a bowl of rice). This is what makes "2 rotis" mean something.
- **Your own:** custom foods and recipes sync like any other record.

**How "2 rotis, dal makhani" works:** the phone sends the text to the server. The AI only picks catalog items and quantities; it never makes up nutrition numbers. Anything it cannot match comes back flagged, and you confirm or fix every item on the Log screen before it saves. Offline, the same box searches the foods cached on the phone instead.

### Exercises

- **Library:** [free-exercise-db](https://github.com/yuhonas/free-exercise-db), 800+ exercises with images, public domain. The text ships in the app; images download on first view.
- **Added on top:** how much each exercise works each muscle (for "where the work goes" and weekly sets per muscle), and a swap list (machine row to dumbbell row) for when a machine is taken.

### Programs

- **Templates** are versioned JSON on the server: days, exercises, sets, rep ranges and a progression rule, for example "top of the range on every set adds 2.5 kg next time".
- **Your program** is a copy of a template, so a template update never changes your plan behind your back. The app offers the new version instead.
- **Your own programs** are the same rows (`programs`, `program_days`, `program_day_exercises`) with no `template_id`, built from scratch on the web dashboard, which pushes rows through `/api/sync/push` like a phone (`apps/web/src/programs.ts`). In the app you start from a ready-made program, edit, and switch. Both use the same rules (`packages/stats/src/program.ts`). One program is active; switching makes the others inactive, clears moved days from today on, and takes over the start date. Past weeks are judged by the program trained that week (`plansByWeek`), so the streak survives a change. If several are active (setup done twice), every screen and the dashboard use the oldest.

## Streaks, history and records

Only the raw logs are stored; every streak, record and total is a function of them, computed by one TypeScript package that runs in the app and in the web dashboard.

| Derived number | Built from | Notes |
| --- | --- | --- |
| Workout streak | Sessions and the weekly plan | Counts weeks where planned workouts were done; rest days and swapped days never break it |
| Logging consistency | Food logs | "4 of 7 days" style, no penalty wording |
| Personal records | Sets | Heaviest set, most reps at a weight, estimated one-rep max |
| Sets per muscle per week | Sets and the exercise muscle map | Drives "where the work goes" and the done screen |
| Trend weight | Weigh-ins | Smoothed average, so one salty dinner does not move it |
| Adaptive maintenance calories | Trend weight and food logs | Turns on after about 3 weeks of both, then suggests target changes |

**Why derived:** editing a set from last Tuesday fixes the record and the streak by itself. Two phones can never disagree about a streak, because neither stores one.

**Where it runs:** the phone computes for its own screens, instantly and offline. The web dashboard runs the same package in the browser, so the Go server only stores and serves logs and never repeats the maths. A year of workouts and meals is a few megabytes, so the phone keeps the full history too.

## Missing features

Onboarding, goal setting and the program picker are the biggest gaps; they decide every target the rest of the app shows.

### Onboarding, in order

1. **Where your data lives:** connect to a server (type the address or scan a QR code from the web dashboard) or use this phone only and connect later.
2. **Sign in** or accept an invite link.
3. **About you:** sex, age, height and weight. Weight and height prefill from Health Connect when you allow it.
4. **Goal:** lose fat, maintain or build muscle, then a pace shown in kg per week and an estimated date.
5. **Targets:** calories from the Mifflin–St Jeor formula times an activity level (taken from your average steps when Health Connect is on), plus a protein target. Every number is editable.
6. **Training:** experience, days per week, minutes per session, equipment (full gym, home dumbbells, bodyweight).
7. **Program:** one recommended split and two alternatives, with a preview of the week. Pick a start day and drag days around right there.
8. **Health Connect:** permissions per data type, background reads and an optional history import.
9. **Reminders:** a workout reminder time; meal nudges off by default.
10. **Land on Today**, with the first workout ready.

### Program picker

| Days a week | Recommended split | Alternatives |
| --- | --- | --- |
| 2 | Full body × 2 | Upper / Lower |
| 3 | Full body × 3 | Push / Pull / Legs |
| 4 | Upper / Lower × 2 | Push / Pull / Legs / Upper |
| 5 | Upper / Lower / Push / Pull / Legs | Push / Pull / Legs / Upper / Lower |
| 6 | Push / Pull / Legs × 2 | Upper / Lower × 3 |

Equipment swaps exercises inside the split, and session length trims sets. Changing program later keeps all history; records carry over because they belong to exercises, not programs.

### Everything else still missing

| Feature | Why it matters |
| --- | --- |
| Barcode scanning | Fastest way to log packaged food |
| Custom foods and recipes | Home dishes with your own portions |
| Exercise swap mid-workout | Machine taken, use the dumbbell version |
| Warm-up sets and a plate calculator | Less maths at the rack |
| Body measurements and progress photos | Progress the scale does not show |
| Notes per set and per session | "Left shoulder felt off" |
| Notifications | Workout reminder, rest timer done with the screen off |
| Export and import | CSV and JSON out, CSV in from other apps |

## Build plan

| Phase | Scope | Done when |
| --- | --- | --- |
| 1 · Phone only | Onboarding and goals; program picker; live workout and rest timer; food log with search; Health Connect sync; stats on the device | Used daily for 2 weeks |
| 2 · Server | Docker image; accounts and devices; push and pull sync; nightly backups; web dashboard and invites; restore on a new phone | A wiped phone restores fully |
| 3 · Fast logging | AI meal parsing; barcode scanning; Indian food catalog; katori and roti units; adaptive targets | A meal logged in under 10 seconds |
| 4 · Share it | Photos and measurements; notifications; iPhone app; export and import; public image and docs | A friend installs it from the README |

Phase 1 is a complete app on one phone, and the local database and sync outbox are built in from day one, so adding the server in phase 2 changes no screens. Each diamond is the test that ends a phase.

## Open questions

- [x] Indian Nutrient Databank: bundled in the image for personal use; downloaded on first start if the image is ever published.
- [x] AI parsing: built in, with Ollama, Claude, ChatGPT and Grok to choose from.
- [x] Web dashboard: history, streaks and user management only; no logging.

