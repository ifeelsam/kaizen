// Copies the built dashboard into the Go server's embed folder.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const from = resolve(import.meta.dirname, '../dist');
const to = resolve(import.meta.dirname, '../../../server/internal/web/dist');
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
cpSync(from, to, { recursive: true });
writeFileSync(resolve(to, '.keep'), '');
console.log(`dashboard copied to ${to}`);
