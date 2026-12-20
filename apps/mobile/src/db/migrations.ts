// Versioned, append-only. Never edit a shipped migration; add a new one.
// Units: kg, g, kcal, seconds (cm for height). Timestamps are ms since epoch (UTC).
// `date` columns are the user's local day as 'YYYY-MM-DD'. Weekdays: 0 = Monday.

export interface Migration {
  version: number;
  sql: string;
}

/** Tables whose rows sync: UUIDv7 id, updated_at, soft delete, server seq. */
export const SYNCED_TABLES = [
  'profile',
  'programs',
  'program_days',
  'program_day_exercises',
  'schedule_overrides',
  'sessions',
  'sets',
  'meals',
  'meal_items',
  'custom_foods',
  'food_favourites',
  'activities',
  'weigh_ins',
  'daily_steps',
  'measurements',
] as const;
export type SyncedTable = (typeof SYNCED_TABLES)[number];

const synced = (name: string, cols: string) => `
CREATE TABLE ${name} (
  id TEXT PRIMARY KEY NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER,
  ${cols}
);`;

const v1 = [
  // One row per person. Goal, targets and settings live together.
  synced(
    'profile',
    `sex TEXT, birth_date TEXT, height_cm REAL,
  goal TEXT, pace_kg_per_week REAL, activity_level TEXT,
  kcal_target INTEGER, protein_g_target INTEGER,
  experience TEXT, days_per_week INTEGER, minutes_per_session INTEGER, equipment TEXT,
  default_rest_s INTEGER NOT NULL DEFAULT 90, units TEXT NOT NULL DEFAULT 'metric',
  reminder_time TEXT, onboarded_at INTEGER`,
  ),

  // Your program is a copy of a template, so template updates never change it behind your back.
  synced('programs', `template_id TEXT, template_version INTEGER, name TEXT NOT NULL, started_on TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1`),
  synced('program_days', `program_id TEXT NOT NULL REFERENCES programs(id), position INTEGER NOT NULL, name TEXT NOT NULL, weekday INTEGER`),
  synced(
    'program_day_exercises',
    `program_day_id TEXT NOT NULL REFERENCES program_days(id), position INTEGER NOT NULL,
  exercise_id TEXT NOT NULL, target_sets INTEGER NOT NULL, rep_min INTEGER NOT NULL, rep_max INTEGER NOT NULL, rest_s INTEGER`,
  ),
  // A change to one date of the base week: a swapped day, a rest day, a short version.
  synced('schedule_overrides', `date TEXT NOT NULL, program_day_id TEXT REFERENCES program_days(id), is_rest INTEGER NOT NULL DEFAULT 0, short INTEGER NOT NULL DEFAULT 0`),

  synced(
    'sessions',
    `date TEXT NOT NULL, program_day_id TEXT REFERENCES program_days(id), name TEXT NOT NULL,
  started_at INTEGER NOT NULL, ended_at INTEGER, status TEXT NOT NULL DEFAULT 'active', note TEXT`,
  ),
  // done_at null = planned but not done. exercise_id is a catalog id (catalog tables arrive with seed data).
  synced(
    'sets',
    `session_id TEXT NOT NULL REFERENCES sessions(id), exercise_id TEXT NOT NULL, position INTEGER NOT NULL, set_index INTEGER NOT NULL,
  weight_kg REAL NOT NULL DEFAULT 0, reps INTEGER NOT NULL DEFAULT 0, effort REAL, is_warmup INTEGER NOT NULL DEFAULT 0, done_at INTEGER, note TEXT`,
  ),

  synced('meals', `date TEXT NOT NULL, eaten_at INTEGER NOT NULL, slot TEXT, note TEXT`),
  // Items copy the food's name and numbers, so a log stands alone if the catalog changes.
  synced(
    'meal_items',
    `meal_id TEXT NOT NULL REFERENCES meals(id), position INTEGER NOT NULL, food_id TEXT, name TEXT NOT NULL,
  amount REAL NOT NULL, unit TEXT NOT NULL, grams REAL NOT NULL,
  kcal REAL NOT NULL, protein_g REAL NOT NULL, carbs_g REAL NOT NULL, fat_g REAL NOT NULL`,
  ),
  // portions: JSON array of {unit, grams}.
  synced('custom_foods', `name TEXT NOT NULL, kcal_100g REAL NOT NULL, protein_100g REAL NOT NULL, carbs_100g REAL NOT NULL, fat_100g REAL NOT NULL, portions TEXT NOT NULL DEFAULT '[]'`),

  synced('weigh_ins', `measured_at INTEGER NOT NULL, weight_kg REAL NOT NULL, source TEXT NOT NULL DEFAULT 'manual'`),
  synced('daily_steps', `date TEXT NOT NULL, steps INTEGER NOT NULL, source TEXT NOT NULL DEFAULT 'health_connect'`),

  // One day has at most one live override and one live step total. Deleted rows free the day.
  `CREATE UNIQUE INDEX schedule_overrides_date ON schedule_overrides(date) WHERE deleted = 0;`,
  `CREATE UNIQUE INDEX daily_steps_date ON daily_steps(date) WHERE deleted = 0;`,
  `CREATE INDEX program_days_program ON program_days(program_id);`,
  `CREATE INDEX program_day_exercises_day ON program_day_exercises(program_day_id);`,
  `CREATE INDEX sessions_date ON sessions(date);`,
  `CREATE INDEX sets_session ON sets(session_id);`,
  `CREATE INDEX meals_date ON meals(date);`,
  `CREATE INDEX meal_items_meal ON meal_items(meal_id);`,
  `CREATE INDEX weigh_ins_measured ON weigh_ins(measured_at);`,

  // Rows changed since the last push. One entry per row; a later write only moves queued_at.
  // The phase 2 sync engine reads the row, pushes it, then clears entries older than the push.
  `CREATE TABLE outbox (
  table_name TEXT NOT NULL,
  row_id TEXT NOT NULL,
  queued_at INTEGER NOT NULL,
  PRIMARY KEY (table_name, row_id)
);`,
].join('\n');

// Reference catalogs shipped with the app. Not synced: they are replaced wholesale when the bundled data changes.
// Muscles, instructions and images are JSON arrays. Portions are JSON [{unit, grams}].
const v2 = `
CREATE TABLE exercises (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  equipment TEXT, level TEXT, mechanic TEXT, force TEXT, category TEXT NOT NULL,
  primary_muscles TEXT NOT NULL, secondary_muscles TEXT NOT NULL, instructions TEXT NOT NULL, images TEXT NOT NULL
);
CREATE INDEX exercises_name ON exercises(name COLLATE NOCASE);
CREATE TABLE foods (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL, category TEXT NOT NULL,
  kcal_100g REAL NOT NULL, protein_100g REAL NOT NULL, carbs_100g REAL NOT NULL, fat_100g REAL NOT NULL,
  portions TEXT NOT NULL
);
CREATE INDEX foods_name ON foods(name COLLATE NOCASE);
CREATE TABLE catalog_meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
`;

// goal_weight_kg: onboarding asks for it, to estimate the date at the chosen pace.
// step_kg: the progression rule, kg to add next time when every set reaches the top of the rep range.
const v3 = `
ALTER TABLE profile ADD COLUMN goal_weight_kg REAL;
ALTER TABLE program_day_exercises ADD COLUMN step_kg REAL NOT NULL DEFAULT 2.5;
`;

// Device-only state that must survive the app closing but is not user data: never synced.
// The running rest timer lives here, as its end time, so it is right when the app comes back.
const v4 = `CREATE TABLE local_state (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);`;

// Favourite foods: user data, so it syncs. food_id is a catalog id or a custom food id. One live row per food.
const v5 = `
${synced('food_favourites', 'food_id TEXT NOT NULL')}
CREATE UNIQUE INDEX food_favourites_food ON food_favourites(food_id) WHERE deleted = 0;
`;

// Health Connect. activities: workouts done outside this app (a walk, a run), read in. Synced like any record.
// health_links is phone-only (a Health Connect id means nothing on another device): which local row is which Health Connect
// record, and the version last written, so a row is never written twice and a deletion coming back can be mapped to its row.
const v6 = `
${synced('activities', `started_at INTEGER NOT NULL, ended_at INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT, source TEXT NOT NULL DEFAULT 'health_connect'`)}
CREATE INDEX activities_started ON activities(started_at);
CREATE TABLE health_links (
  local_table TEXT NOT NULL,
  local_id TEXT NOT NULL,
  hc_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  PRIMARY KEY (local_table, local_id)
);
CREATE UNIQUE INDEX health_links_hc ON health_links(local_table, hc_id);
`;

// Daily steps target, editable in Settings. Null = the default (5,000).
const v7 = `ALTER TABLE profile ADD COLUMN steps_target INTEGER;`;

// The barcode a food of your own was made for, so scanning it again finds it at once, even with no signal.
// For a recipe, its ingredients (JSON), so it can be opened and changed later.
const v8 = `ALTER TABLE custom_foods ADD COLUMN barcode TEXT; ALTER TABLE custom_foods ADD COLUMN recipe TEXT; CREATE INDEX custom_foods_barcode ON custom_foods(barcode);`;

// Body measurements (waist, arm...), in centimetres. The cursor is reset so that a phone which synced before this version,
// and so skipped any measurements another phone had sent, pulls everything once more.
const v9 = `
${synced('measurements', 'measured_at INTEGER NOT NULL, kind TEXT NOT NULL, value_cm REAL NOT NULL')}
CREATE INDEX measurements_measured ON measurements(measured_at);
DELETE FROM local_state WHERE key = 'sync_cursor';
`;

export const MIGRATIONS: Migration[] = [
  { version: 1, sql: v1 },
  { version: 2, sql: v2 },
  { version: 3, sql: v3 },
  { version: 4, sql: v4 },
  { version: 5, sql: v5 },
  { version: 6, sql: v6 },
  { version: 7, sql: v7 },
  { version: 8, sql: v8 },
  { version: 9, sql: v9 },
];
