/**
 * Writes openapi.json (docs/api/openapi.json — source for future typed/mobile clients). Needs no database or Redis
 * connection: the app is built but never listens, and nothing is queried.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { buildOpenApiDocument, createApp } from './bootstrap.js';
import { loadConfig } from './config/env.js';
import { createLogger } from './common/logging/logger.js';

const config = loadConfig({
  DATABASE_URL: 'postgresql://openapi:openapi@127.0.0.1:1/openapi',
  JWT_SECRET: 'openapi-generation-only-not-a-secret-000000',
  HASH_PEPPER: 'openapi-generation-only',
  OPENAPI_ENABLED: 'false',
  LOG_LEVEL: 'warn',
});
const app = await createApp(config, createLogger('warn'));
await app.init();
const out = resolve(process.argv[2] ?? '../../docs/api/openapi.json');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(buildOpenApiDocument(app), null, 2));
await app.close();
console.warn(`OpenAPI written to ${out}`);
