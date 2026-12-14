/** What can be read from Health Connect, and what can be written to it. */
export type ReadType = 'steps' | 'weight' | 'exercise';
export type WriteType = 'weight' | 'exercise' | 'nutrition';
export type Permission = `read:${ReadType}` | `write:${WriteType}` | 'read:background' | 'read:history';

/** A record read from Health Connect. `id` is its Health Connect id; `origin` is the package that wrote it. */
export type HcRecord =
  | { kind: 'steps'; id: string; start: number; end: number; count: number; origin: string }
  | { kind: 'weight'; id: string; time: number; kg: number; origin: string }
  | { kind: 'exercise'; id: string; start: number; end: number; exerciseType: number; title: string | null; origin: string };

export interface Changes {
  upserts: HcRecord[];
  deletedIds: string[];
  nextToken: string;
  /** The token is too old (Health Connect keeps them about 30 days): read the recent past again instead. */
  expired: boolean;
}

/** A record to write. `clientRecordId` is our row's UUID and `version` its updated_at, so writing again replaces, never duplicates. */
export type HcWrite =
  | { kind: 'weight'; clientRecordId: string; version: number; time: number; kg: number }
  | { kind: 'exercise'; clientRecordId: string; version: number; start: number; end: number; title: string }
  | { kind: 'nutrition'; clientRecordId: string; version: number; start: number; end: number; name: string | null; kcal: number; protein: number; carbs: number; fat: number };

/** The native Health Connect module, as the sync engine sees it. The Android module implements it; tests use a fake. */
export interface HealthBridge {
  status(): Promise<'available' | 'update-required' | 'unavailable'>;
  granted(): Promise<Permission[]>;
  requestPermissions(wanted: Permission[]): Promise<Permission[]>;
  getChangesToken(type: ReadType): Promise<string>;
  getChanges(type: ReadType, token: string): Promise<Changes>;
  readSince(type: ReadType, sinceMs: number): Promise<HcRecord[]>;
  /** Total steps for each local calendar day ('YYYY-MM-DD'), as Health Connect counts them across apps. */
  aggregateSteps(dates: string[]): Promise<Record<string, number>>;
  /** Returns the Health Connect id of each record written, by clientRecordId. */
  write(items: HcWrite[]): Promise<Record<string, string>>;
  deleteByClientIds(type: WriteType, ids: string[]): Promise<void>;
  /** The package name Health Connect reports as the data origin of our own records. */
  ownPackage(): string;
}
