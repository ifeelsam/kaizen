import { MIGRATIONS, type Migration } from './migrations';
import type { Db } from './types';

/** Applies every migration newer than PRAGMA user_version, each in its own transaction. */
export async function migrate(db: Db, migrations: Migration[] = MIGRATIONS): Promise<void> {
  const [{ user_version }] = await db.all<{ user_version: number }>('PRAGMA user_version');
  const latest = migrations[migrations.length - 1]?.version ?? 0;
  if (user_version > latest) throw new Error(`Database version ${user_version} is newer than this app (${latest}). Update the app.`);
  for (const m of migrations) {
    if (m.version <= user_version) continue;
    await db.transaction(async () => {
      await db.exec(m.sql);
      await db.exec(`PRAGMA user_version = ${m.version}`);
    });
  }
}
