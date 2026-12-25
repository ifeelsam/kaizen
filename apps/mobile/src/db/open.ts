import { catalogVersion, exercises, foods } from '@fitness/data';
import { getRandomBytes } from 'expo-crypto';
import { openDatabaseAsync } from 'expo-sqlite';
import { migrate } from './migrate';
import { seedCatalog } from './seed';
import { scheduleServerSync } from '../sync/runtime';
import { createStore, type Store } from './store';
import type { Db } from './types';
import { createUuidv7 } from '@fitness/stats';

export interface App {
  db: Db;
  store: Store;
}

let opened: Promise<App> | undefined;

/** Opens the local database once, migrates it, and returns the db and the write store. */
export function getApp(): Promise<App> {
  opened ??= (async () => {
    const sqlite = await openDatabaseAsync('kaizen.db');
    await sqlite.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
    const db: Db = {
      exec: (sql) => sqlite.execAsync(sql),
      run: async (sql, params = []) => void (await sqlite.runAsync(sql, params)),
      all: (sql, params = []) => sqlite.getAllAsync(sql, params),
      async transaction(fn) {
        // IMMEDIATE, not a plain BEGIN: the workout notification's buttons write from Kotlin on their own connection. Taking the
        // write lock first means one waits for the other; a plain BEGIN that reads and then writes would fail instead.
        await sqlite.execAsync('BEGIN IMMEDIATE');
        try {
          const result = await fn();
          await sqlite.execAsync('COMMIT');
          return result;
        } catch (e) {
          await sqlite.execAsync('ROLLBACK').catch(() => undefined);
          throw e;
        }
      },
    };
    await migrate(db);
    await seedCatalog(db, { version: catalogVersion, exercises, foods });
    // Every save also asks for a server sync (a no-op until a server is connected).
    const app: App = { db, store: createStore(db, { newId: createUuidv7(getRandomBytes), onWrite: () => scheduleServerSync(app) }) };
    return app;
  })();
  return opened;
}
