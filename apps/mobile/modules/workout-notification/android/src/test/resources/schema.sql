CREATE TABLE activities (
  id TEXT PRIMARY KEY NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER,
  started_at INTEGER NOT NULL, ended_at INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT, source TEXT NOT NULL DEFAULT 'health_connect'
);
CREATE TABLE catalog_meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
CREATE TABLE custom_foods (
  id TEXT PRIMARY KEY NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER,
  name TEXT NOT NULL, kcal_100g REAL NOT NULL, protein_100g REAL NOT NULL, carbs_100g REAL NOT NULL, fat_100g REAL NOT NULL, portions TEXT NOT NULL DEFAULT '[]'
, barcode TEXT, recipe TEXT);
CREATE TABLE daily_steps (
  id TEXT PRIMARY KEY NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER,
  date TEXT NOT NULL, steps INTEGER NOT NULL, source TEXT NOT NULL DEFAULT 'health_connect'
);
CREATE TABLE exercises (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  equipment TEXT, level TEXT, mechanic TEXT, force TEXT, category TEXT NOT NULL,
  primary_muscles TEXT NOT NULL, secondary_muscles TEXT NOT NULL, instructions TEXT NOT NULL, images TEXT NOT NULL
);
CREATE TABLE food_favourites (
  id TEXT PRIMARY KEY NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER,
  food_id TEXT NOT NULL
);
CREATE TABLE foods (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL, category TEXT NOT NULL,
  kcal_100g REAL NOT NULL, protein_100g REAL NOT NULL, carbs_100g REAL NOT NULL, fat_100g REAL NOT NULL,
  portions TEXT NOT NULL
);
CREATE TABLE health_links (
  local_table TEXT NOT NULL,
  local_id TEXT NOT NULL,
  hc_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  PRIMARY KEY (local_table, local_id)
);
CREATE TABLE local_state (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
CREATE TABLE meal_items (
  id TEXT PRIMARY KEY NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER,
  meal_id TEXT NOT NULL REFERENCES meals(id), position INTEGER NOT NULL, food_id TEXT, name TEXT NOT NULL,
  amount REAL NOT NULL, unit TEXT NOT NULL, grams REAL NOT NULL,
  kcal REAL NOT NULL, protein_g REAL NOT NULL, carbs_g REAL NOT NULL, fat_g REAL NOT NULL
);
CREATE TABLE meals (
  id TEXT PRIMARY KEY NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER,
  date TEXT NOT NULL, eaten_at INTEGER NOT NULL, slot TEXT, note TEXT
);
CREATE TABLE measurements (
  id TEXT PRIMARY KEY NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER,
  measured_at INTEGER NOT NULL, kind TEXT NOT NULL, value_cm REAL NOT NULL
);
CREATE TABLE outbox (
  table_name TEXT NOT NULL,
  row_id TEXT NOT NULL,
  queued_at INTEGER NOT NULL,
  PRIMARY KEY (table_name, row_id)
);
CREATE TABLE profile (
  id TEXT PRIMARY KEY NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER,
  sex TEXT, birth_date TEXT, height_cm REAL,
  goal TEXT, pace_kg_per_week REAL, activity_level TEXT,
  kcal_target INTEGER, protein_g_target INTEGER,
  experience TEXT, days_per_week INTEGER, minutes_per_session INTEGER, equipment TEXT,
  default_rest_s INTEGER NOT NULL DEFAULT 90, units TEXT NOT NULL DEFAULT 'metric',
  reminder_time TEXT, onboarded_at INTEGER
, goal_weight_kg REAL, steps_target INTEGER);
CREATE TABLE program_day_exercises (
  id TEXT PRIMARY KEY NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER,
  program_day_id TEXT NOT NULL REFERENCES program_days(id), position INTEGER NOT NULL,
  exercise_id TEXT NOT NULL, target_sets INTEGER NOT NULL, rep_min INTEGER NOT NULL, rep_max INTEGER NOT NULL, rest_s INTEGER
, step_kg REAL NOT NULL DEFAULT 2.5);
CREATE TABLE program_days (
  id TEXT PRIMARY KEY NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER,
  program_id TEXT NOT NULL REFERENCES programs(id), position INTEGER NOT NULL, name TEXT NOT NULL, weekday INTEGER
);
CREATE TABLE programs (
  id TEXT PRIMARY KEY NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER,
  template_id TEXT, template_version INTEGER, name TEXT NOT NULL, started_on TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE schedule_overrides (
  id TEXT PRIMARY KEY NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER,
  date TEXT NOT NULL, program_day_id TEXT REFERENCES program_days(id), is_rest INTEGER NOT NULL DEFAULT 0, short INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE sessions (
  id TEXT PRIMARY KEY NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER,
  date TEXT NOT NULL, program_day_id TEXT REFERENCES program_days(id), name TEXT NOT NULL,
  started_at INTEGER NOT NULL, ended_at INTEGER, status TEXT NOT NULL DEFAULT 'active', note TEXT
);
CREATE TABLE sets (
  id TEXT PRIMARY KEY NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER,
  session_id TEXT NOT NULL REFERENCES sessions(id), exercise_id TEXT NOT NULL, position INTEGER NOT NULL, set_index INTEGER NOT NULL,
  weight_kg REAL NOT NULL DEFAULT 0, reps INTEGER NOT NULL DEFAULT 0, effort REAL, is_warmup INTEGER NOT NULL DEFAULT 0, done_at INTEGER, note TEXT
);
CREATE TABLE weigh_ins (
  id TEXT PRIMARY KEY NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER,
  measured_at INTEGER NOT NULL, weight_kg REAL NOT NULL, source TEXT NOT NULL DEFAULT 'manual'
);
CREATE INDEX activities_started ON activities(started_at);
CREATE INDEX custom_foods_barcode ON custom_foods(barcode);
CREATE UNIQUE INDEX daily_steps_date ON daily_steps(date) WHERE deleted = 0;
CREATE INDEX exercises_name ON exercises(name COLLATE NOCASE);
CREATE UNIQUE INDEX food_favourites_food ON food_favourites(food_id) WHERE deleted = 0;
CREATE INDEX foods_name ON foods(name COLLATE NOCASE);
CREATE UNIQUE INDEX health_links_hc ON health_links(local_table, hc_id);
CREATE INDEX meal_items_meal ON meal_items(meal_id);
CREATE INDEX meals_date ON meals(date);
CREATE INDEX measurements_measured ON measurements(measured_at);
CREATE INDEX program_day_exercises_day ON program_day_exercises(program_day_id);
CREATE INDEX program_days_program ON program_days(program_id);
CREATE UNIQUE INDEX schedule_overrides_date ON schedule_overrides(date) WHERE deleted = 0;
CREATE INDEX sessions_date ON sessions(date);
CREATE INDEX sets_session ON sets(session_id);
CREATE INDEX weigh_ins_measured ON weigh_ins(measured_at);
