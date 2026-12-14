import type { Changes, HcRecord, HcWrite, HealthBridge, Permission, ReadType, WriteType } from './types';

/**
 * An in-memory Health Connect for tests. It follows the real rules that matter: changes are read by token,
 * a record with the same clientRecordId is only replaced by a higher version, and our own writes show up
 * in later changes with our package as the origin.
 */
export class FakeBridge implements HealthBridge {
  perms: Permission[] = ['read:steps', 'read:weight', 'read:exercise', 'write:weight', 'write:exercise', 'write:nutrition'];
  availability: 'available' | 'update-required' | 'unavailable' = 'available';
  readonly own = 'app.kaizen.fitness';
  records: HcRecord[] = [];
  log: { seq: number; type: ReadType; id: string }[] = [];
  seq = 0;
  expiredTokens = new Set<string>();
  stepsByDate: Record<string, number> = {};
  /** Make this call throw. */
  failChanges: ReadType | null = null;
  failWrite = false;
  /** Runs just after a read returns: a record arriving while the sync is in progress. */
  afterRead: ((type: ReadType) => void) | null = null;

  calls = {
    tokens: [] as ReadType[],
    changes: [] as ReadType[],
    readSince: [] as { type: ReadType; since: number }[],
    aggregate: [] as string[][],
    writes: [] as HcWrite[],
    deletes: [] as { type: WriteType; ids: string[] }[],
  };

  /** What we have written, by clientRecordId. */
  written = new Map<string, { hcId: string; version: number; item: HcWrite }>();
  private nextHc = 1;

  status = async () => this.availability;
  granted = async () => this.perms;
  requestPermissions = async (wanted: Permission[]) => {
    this.perms = [...new Set([...this.perms, ...wanted])];
    return this.perms;
  };
  ownPackage = () => this.own;

  add(r: HcRecord) {
    this.records.push(r);
    this.log.push({ seq: ++this.seq, type: r.kind, id: r.id });
  }
  edit(id: string, patch: Partial<HcRecord>) {
    const i = this.records.findIndex((r) => r.id === id);
    this.records[i] = { ...this.records[i]!, ...patch } as HcRecord;
    this.log.push({ seq: ++this.seq, type: this.records[i]!.kind, id });
  }
  remove(id: string) {
    const r = this.records.find((x) => x.id === id)!;
    this.records = this.records.filter((x) => x.id !== id);
    this.log.push({ seq: ++this.seq, type: r.kind, id });
  }

  getChangesToken = async (type: ReadType) => {
    this.calls.tokens.push(type);
    return `${type}:${this.seq}`; // tokens belong to one record type, as in Health Connect
  };

  getChanges = async (type: ReadType, token: string): Promise<Changes> => {
    this.calls.changes.push(type);
    if (this.failChanges === type) throw new Error(`${type} unavailable`);
    if (this.expiredTokens.has(token)) return { upserts: [], deletedIds: [], nextToken: `${type}:${this.seq}`, expired: true };
    const since = Number(token.split(':')[1]);
    const ids = [...new Set(this.log.filter((l) => l.type === type && l.seq > since).map((l) => l.id))];
    const upserts: HcRecord[] = [];
    const deletedIds: string[] = [];
    for (const id of ids) {
      const r = this.records.find((x) => x.id === id);
      if (r) upserts.push(r);
      else deletedIds.push(id);
    }
    return { upserts, deletedIds, nextToken: `${type}:${this.seq}`, expired: false };
  };

  readSince = async (type: ReadType, since: number) => {
    this.calls.readSince.push({ type, since });
    const found = this.records.filter((r) => r.kind === type && (r.kind === 'weight' ? r.time : r.start) >= since);
    this.afterRead?.(type);
    return found;
  };

  aggregateSteps = async (dates: string[]) => {
    this.calls.aggregate.push([...dates]);
    return Object.fromEntries(dates.map((d) => [d, this.stepsByDate[d] ?? 0]));
  };

  write = async (items: HcWrite[]) => {
    if (this.failWrite) throw new Error('write failed');
    const out: Record<string, string> = {};
    for (const item of items) {
      this.calls.writes.push(item);
      const prev = this.written.get(item.clientRecordId);
      if (prev && item.version <= prev.version) {
        out[item.clientRecordId] = prev.hcId;
        continue;
      }
      const hcId = prev?.hcId ?? `hc-${this.nextHc++}`;
      this.written.set(item.clientRecordId, { hcId, version: item.version, item });
      out[item.clientRecordId] = hcId;
      // Health Connect shows our own writes back to us, with our package as the origin.
      if (item.kind === 'weight') {
        const rec: HcRecord = { kind: 'weight', id: hcId, time: item.time, kg: item.kg, origin: this.own };
        if (prev) this.edit(hcId, rec);
        else this.add(rec);
      }
    }
    return out;
  };

  deleteByClientIds = async (type: WriteType, ids: string[]) => {
    this.calls.deletes.push({ type, ids });
    for (const id of ids) {
      const w = this.written.get(id);
      if (w) {
        this.written.delete(id);
        if (type === 'weight') this.remove(w.hcId);
      }
    }
  };
}
