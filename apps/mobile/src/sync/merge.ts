// The rule that decides which version of a row wins. The Go server applies the same one (server/internal/sync/merge.go)
// and both are tested against the cases in api/merge-cases.json, so a phone and the server always settle on the same row.

export interface Versioned {
  updated_at: number;
  deleted: boolean;
}

/**
 * Returns the row to keep when `incoming` meets `have` (null if there is none), and whether that differs from `have`.
 * - A delete beats any edit, and a deleted row is never revived: the app never un-deletes (re-adding makes a new row),
 *   so a "revival" can only be a device that has not heard of the delete yet.
 * - Otherwise the newest updated_at wins; on an exact tie the row we have stays, so a repeat changes nothing.
 * - A delete keeps its own timestamp, so the result does not depend on the order things arrive in.
 */
export function merge<T extends Versioned>(have: T | null, incoming: T): { keep: T; changed: boolean } {
  if (!have) return { keep: incoming, changed: true };
  if (have.deleted && !incoming.deleted) return { keep: have, changed: false };
  if (!have.deleted && incoming.deleted) return { keep: incoming, changed: true };
  if (incoming.updated_at > have.updated_at) return { keep: incoming, changed: true };
  return { keep: have, changed: false };
}
