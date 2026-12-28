-- name: CountUsers :one
SELECT COUNT(*) FROM users;

-- name: CreateFirstAdmin :execrows
INSERT INTO users (id, name, password_hash, is_admin, created_at)
SELECT sqlc.arg(id), sqlc.arg(name), sqlc.arg(password_hash), 1, sqlc.arg(created_at)
WHERE NOT EXISTS (SELECT 1 FROM users);

-- name: CreateUser :exec
INSERT INTO users (id, name, password_hash, is_admin, created_at) VALUES (?, ?, ?, 0, ?);

-- name: GetUserByName :one
SELECT * FROM users WHERE name = ?;

-- name: GetUser :one
SELECT * FROM users WHERE id = ?;

-- name: ListUsers :many
SELECT u.id, u.name, u.is_admin, u.created_at,
       CAST(COALESCE(MAX(d.last_sync_at), 0) AS INTEGER) AS last_sync_at
FROM users u LEFT JOIN devices d ON d.user_id = u.id
GROUP BY u.id
ORDER BY u.created_at;

-- name: CountAdmins :one
SELECT COUNT(*) FROM users WHERE is_admin = 1;

-- name: DeleteUser :execrows
DELETE FROM users WHERE id = ?;

-- name: CreateDevice :exec
INSERT INTO devices (id, user_id, name, token_hash, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?);

-- name: GetDeviceByToken :one
SELECT d.id AS device_id, d.name AS device_name, d.created_at AS device_created_at, d.last_seen_at, d.last_sync_at,
       u.id AS user_id, u.name AS user_name, u.is_admin, u.created_at AS user_created_at
FROM devices d JOIN users u ON u.id = d.user_id
WHERE d.token_hash = ?;

-- name: TouchDevice :exec
UPDATE devices SET last_seen_at = ? WHERE id = ?;

-- name: ListDevices :many
SELECT * FROM devices WHERE user_id = ? ORDER BY created_at;

-- name: GetDevice :one
SELECT * FROM devices WHERE id = ? AND user_id = ?;

-- name: DeleteDevice :execrows
DELETE FROM devices WHERE id = ? AND user_id = ?;

-- name: CreateInvite :exec
INSERT INTO invites (id, token_hash, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?);

-- name: ListPendingInvites :many
SELECT * FROM invites WHERE used_at IS NULL AND expires_at > ? ORDER BY created_at;

-- name: DeleteInvite :execrows
DELETE FROM invites WHERE id = ? AND used_at IS NULL;

-- name: UseInvite :execrows
UPDATE invites SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?;

-- name: GetInviterName :one
SELECT u.name FROM invites i JOIN users u ON u.id = i.created_by WHERE i.token_hash = ? AND i.used_at IS NULL AND i.expires_at > ?;
