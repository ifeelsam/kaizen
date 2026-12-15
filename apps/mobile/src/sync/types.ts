import type { PullResult, PushResult, SyncRecord } from '@fitness/api';

/** The two calls sync needs from a server. The real one talks HTTP; tests use an in-memory server. */
export interface Transport {
  push(records: SyncRecord[]): Promise<PushResult>;
  pull(since: number, limit: number): Promise<PullResult>;
}

/** A sync that failed for a reason the person can act on. `code` is the server's stable error code, or `offline`. */
export class SyncError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 0,
  ) {
    super(message);
    this.name = 'SyncError';
  }
}

export interface SyncReport {
  /** Rows sent to the server. */
  pushed: number;
  /** Rows received from the server. */
  pulled: number;
  /** Received rows that changed this phone's copy. */
  applied: number;
  /** Rows where two devices had claimed the same day, food or profile and one had to give way. */
  conflicts: number;
  at: number;
}
