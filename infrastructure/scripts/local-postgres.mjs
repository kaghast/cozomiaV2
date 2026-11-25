#!/usr/bin/env node
/**
 * Local PostgreSQL without Docker (developer convenience only — production uses the
 * postgres container). Data lives in .local/pg (git-ignored).
 *
 *   pnpm db:local          start and keep running (Ctrl+C to stop)
 *
 * Connection: postgresql://cozomia:cozomia@127.0.0.1:54329/cozomia
 * A second database `cozomia_test` is created for integration tests.
 */
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const dataDir = resolve(import.meta.dirname, '../../.local/pg');
const port = Number(process.env.LOCAL_PG_PORT ?? 54329);

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'cozomia',
  password: 'cozomia',
  port,
  persistent: true,
  // Windows locale names may contain non-ASCII chars that initdb rejects; collation is set per DB anyway.
  initdbFlags: ['--no-locale', '--encoding=UTF8'],
  onLog: () => {},
});

const fresh = !existsSync(resolve(dataDir, 'PG_VERSION'));
if (fresh) await pg.initialise();
await pg.start();
for (const name of ['cozomia', 'cozomia_test']) {
  try {
    await pg.createDatabase(name);
  } catch {
    /* already exists */
  }
}
console.warn(`[local-postgres] running on postgresql://cozomia:cozomia@127.0.0.1:${port}/cozomia`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);
