export type Value = string | number | null;

// Minimal async surface so the same code runs on expo-sqlite (app) and node:sqlite (tests).
export interface Db {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: Value[]): Promise<void>;
  all<T>(sql: string, params?: Value[]): Promise<T[]>;
  /** Commits if fn resolves, rolls back if it throws. Do not nest. */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
}
