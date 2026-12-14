import { createRequire } from 'node:module';
import type { Db, Value } from './types';

// vite cannot resolve the bare `node:sqlite` builtin, so load it through require.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

export function memoryDb(): Db {
  const d = new DatabaseSync(':memory:');
  d.exec('PRAGMA foreign_keys = ON');
  return {
    async exec(sql) {
      d.exec(sql);
    },
    async run(sql, params = []) {
      d.prepare(sql).run(...params);
    },
    async all<T>(sql: string, params: Value[] = []) {
      return d.prepare(sql).all(...params) as T[];
    },
    async transaction(fn) {
      d.exec('BEGIN');
      try {
        const r = await fn();
        d.exec('COMMIT');
        return r;
      } catch (e) {
        d.exec('ROLLBACK');
        throw e;
      }
    },
  };
}
