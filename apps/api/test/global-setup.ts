import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

/**
 * Applies migrations to the dedicated test database once per run.
 * TEST_DATABASE_URL must point at a disposable database (tables are truncated between tests).
 */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL is required for API tests (see .env.example)');
  if (!/test/i.test(url)) throw new Error('Refusing to run tests: TEST_DATABASE_URL must name a test database');
  const dbDir = resolve(import.meta.dirname, '../../../packages/database');
  const prismaCli = createRequire(resolve(dbDir, 'package.json')).resolve('prisma/build/index.js');
  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    cwd: dbDir,
    env: { ...process.env, DATABASE_URL: url, DATABASE_MIGRATION_URL: url },
    stdio: 'inherit',
  });
}
