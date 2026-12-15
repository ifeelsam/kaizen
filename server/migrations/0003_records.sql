-- Every synced row from every phone, one record per (user, table, id). `data` holds the row's other columns as
-- JSON exactly as the app sent them, so a new app column needs no server migration. `seq` counts up per user and
-- is the pull cursor. Deleted rows stay as tombstones.
CREATE TABLE records (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tbl TEXT NOT NULL,
  id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (user_id, tbl, id)
) WITHOUT ROWID;
CREATE UNIQUE INDEX records_seq ON records(user_id, seq);
