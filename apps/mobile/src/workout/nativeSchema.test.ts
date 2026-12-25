import { expect, it } from 'vitest';
import { migrate } from '../db/migrate';
import { memoryDb } from '../db/testDb';

// The notification's buttons write to this database from Kotlin. Its tests run on this schema, so a migration that changes a
// table fails here first: run `vitest -u`, then the Kotlin tests.
it('the schema the Kotlin tests use is the real one', async () => {
  const db = memoryDb();
  await migrate(db);
  const rows = await db.all<{ sql: string }>("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type DESC, name");
  await expect(rows.map((r) => `${r.sql};`).join('\n') + '\n').toMatchFileSnapshot('../../modules/workout-notification/android/src/test/resources/schema.sql');
});
