// Package sync holds the rule that decides which version of a row the server keeps. It is pure (no database,
// no HTTP) so every case is a plain test. The phone's sync code applies the same rule to rows it pulls.
package sync

import "encoding/json"

// Row is one synced row as the server stores it: the envelope the phone sends, plus every other column as JSON.
type Row struct {
	Table     string
	ID        string
	UpdatedAt int64 // ms since epoch, set by the device that last changed the row
	Deleted   bool  // a tombstone: rows are never removed, only marked
	Data      json.RawMessage
}

// Merge returns the row to keep when `in` arrives and the server holds `have` (nil if it has none), and whether
// that differs from what the server held.
//
//   - A delete beats an edit, whatever their timestamps, and a deleted row is never revived. The phone never
//     un-deletes a row (re-adding something makes a new row with a new id), so a "revival" can only be a stale
//     device that has not heard about the delete yet.
//   - Otherwise the newest updated_at wins. On an exact tie the stored row stays, so sending the same batch
//     twice changes nothing.
//   - A delete keeps the later of the two timestamps, so the tombstone never looks older than a change it replaced.
func Merge(have *Row, in Row) (keep Row, changed bool) {
	if have == nil {
		return in, true
	}
	switch {
	case have.Deleted && !in.Deleted:
		return *have, false
	case !have.Deleted && in.Deleted:
		in.UpdatedAt = max(in.UpdatedAt, have.UpdatedAt)
		return in, true
	case in.UpdatedAt > have.UpdatedAt:
		return in, true
	default:
		return *have, false
	}
}
