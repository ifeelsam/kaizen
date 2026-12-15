-- Server-wide key/value settings (e.g. the sync counter lives in its own table later).
CREATE TABLE meta (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
