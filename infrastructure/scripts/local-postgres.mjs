#!/usr/bin/env node
/**
 * Local PostgreSQL without Docker (developer convenience only — production uses the
 * postgres container). Data lives in .local/pg (git-ignored).
 *
 *   pnpm db:local          start and keep running (Ctrl+C to stop)
 *
 * Connection: postgresql://cozomia:cozomia@127.0.0.1:54329/cozomia
 * A second database `cozomia_test` is created for integration tests.
 *
 * Databases use the ICU `tr-TR` collation so lower()/upper()/ILIKE and sorting follow Turkish
 * rules (İ/i, I/ı, Ö/ö …) — same as production (POSTGRES_INITDB_ARGS in the compose files).
 */
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const dataDir = resolve(root, '.local/pg');
const port = Number(process.env.LOCAL_PG_PORT ?? 54329);
const { Client } = createRequire(resolve(root, 'packages/database/package.json'))('pg');

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'cozomia',
  password: 'cozomia',
  port,
  persistent: true,
  // Windows locale names may contain non-ASCII chars that initdb rejects; databases use ICU tr-TR.
  initdbFlags: ['--no-locale', '--encoding=UTF8'],
  onLog: () => {},
});

const fresh = !existsSync(resolve(dataDir, 'PG_VERSION'));
if (fresh) await pg.initialise();
await pg.start();

const admin = new Client({ connectionString: `postgresql://cozomia:cozomia@127.0.0.1:${port}/postgres` });
await admin.connect();
for (const name of ['cozomia', 'cozomia_test']) {
  const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
  if (!rowCount) {
    await admin.query(`CREATE DATABASE ${name} TEMPLATE template0 ENCODING 'UTF8' LOCALE_PROVIDER icu ICU_LOCALE 'tr-TR' LOCALE 'C'`);
    console.warn(`[local-postgres] created database ${name} (ICU tr-TR)`);
  }
}
await admin.end();
console.warn(`[local-postgres] running on postgresql://cozomia:cozomia@127.0.0.1:${port}/cozomia`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);
