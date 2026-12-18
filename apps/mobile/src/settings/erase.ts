import { SYNCED_TABLES } from '../db/migrations';
import type { Db } from '../db/types';

/**
 * Removes everything that is yours from this phone: every row of every synced table (deleted ones too, this is not a sync
 * delete), what was waiting to be sent, the sync position and the Health Connect links. The bundled exercise and food lists
 * stay, they are not personal. All of it goes or none of it does.
 */
export async function eraseAllData(db: Db): Promise<void> {
  await db.transaction(async () => {
    // children before parents: SYNCED_TABLES lists parents first
    for (const t of [...SYNCED_TABLES].reverse()) await db.run(`DELETE FROM ${t}`);
    for (const t of ['outbox', 'local_state', 'health_links']) await db.run(`DELETE FROM ${t}`);
  });
}
