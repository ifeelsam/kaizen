export interface WritableRow {
  id: string;
  updatedAt: number;
  deleted: boolean;
}

/**
 * Which rows to write to Health Connect and which to remove from it. A row is written when it has never been
 * written, or changed since (its updated_at is the version we sent last time). A deleted row is removed only
 * if it was written. Rows that are unchanged are left alone, so a sync that finds nothing new does nothing.
 */
export function planWrites(rows: WritableRow[], links: Map<string, { hcId: string; version: number }>): { upsert: string[]; remove: string[] } {
  const upsert: string[] = [];
  const remove: string[] = [];
  for (const r of rows) {
    const link = links.get(r.id);
    if (r.deleted) {
      if (link) remove.push(r.id);
    } else if (!link || r.updatedAt > link.version) upsert.push(r.id);
  }
  return { upsert, remove };
}
