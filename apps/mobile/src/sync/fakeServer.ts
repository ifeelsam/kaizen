import type { PullResult, PushResult, SyncRecord } from '@fitness/api';
import { merge } from './merge';
import type { Transport } from './types';

/**
 * An in-memory sync server for one person's data. It follows the real server's rules (merge by id, a seq per change,
 * paged pulls) using the same merge rule, so engine tests exercise the whole round trip.
 */
export class FakeServer {
  rows = new Map<string, SyncRecord & { seq: number }>();
  lastSeq = 0;
  pushCalls: SyncRecord[][] = [];
  pullCalls: { since: number; limit: number }[] = [];
  /** Make the nth (1-based) pull call from now on throw. */
  failPullNumber: number | null = null;
  /** Make the next push apply on the server, then throw (the reply was lost). */
  loseNextPushReply = false;
  failPush = false;
  /** Runs after a push is applied and before the reply returns: something the phone does mid-flight. */
  duringPush: (() => Promise<void>) | null = null;

  /** Puts a row straight into the server, as if another device had pushed it. */
  put(rec: SyncRecord) {
    this.apply(rec);
  }

  private apply(r: SyncRecord) {
    const key = `${r.table}/${r.id}`;
    const have = this.rows.get(key);
    const { keep, changed } = merge(have ? { ...have } : null, r);
    if (changed) {
      this.lastSeq += 1;
      this.rows.set(key, { ...keep, seq: this.lastSeq });
    }
    return { seq: this.rows.get(key)!.seq, applied: changed };
  }

  transport(): Transport {
    return {
      push: async (records): Promise<PushResult> => {
        this.pushCalls.push(records);
        if (this.failPush) throw new Error('network down');
        const results = records.map((r) => ({ table: r.table, id: r.id, ...this.apply(r) }));
        if (this.duringPush) await this.duringPush();
        if (this.loseNextPushReply) {
          this.loseNextPushReply = false;
          throw new Error('connection dropped');
        }
        return { results, server_time: Date.now() };
      },
      pull: async (since, limit): Promise<PullResult> => {
        this.pullCalls.push({ since, limit });
        if (this.failPullNumber !== null && --this.failPullNumber === 0) {
          this.failPullNumber = null;
          throw new Error('network down');
        }
        const all = [...this.rows.values()].filter((r) => r.seq > since).sort((a, b) => a.seq - b.seq);
        const page = all.slice(0, limit);
        return {
          records: page.map((r) => ({ ...r })),
          next_seq: page.length ? page[page.length - 1]!.seq : since,
          has_more: all.length > limit,
          server_time: Date.now(),
        };
      },
    };
  }
}
