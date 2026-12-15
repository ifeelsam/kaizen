-- name: GetRecord :one
SELECT * FROM records WHERE user_id = ? AND tbl = ? AND id = ?;

-- name: PutRecord :exec
INSERT INTO records (user_id, tbl, id, seq, updated_at, deleted, data) VALUES (?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (user_id, tbl, id) DO UPDATE SET seq = excluded.seq, updated_at = excluded.updated_at, deleted = excluded.deleted, data = excluded.data;

-- name: LastSeq :one
SELECT CAST(COALESCE(MAX(seq), 0) AS INTEGER) FROM records WHERE user_id = ?;

-- name: ListRecordsSince :many
SELECT * FROM records WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?;

-- name: MarkDeviceSynced :exec
UPDATE devices SET last_sync_at = ? WHERE id = ?;
