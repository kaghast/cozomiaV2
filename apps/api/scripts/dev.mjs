#!/usr/bin/env node
/**
 * Cross-platform dev runner: TypeScript in watch mode + node --watch on the compiled output.
 * Usage: pnpm --filter @cozomia/api dev            (API)
 *        pnpm --filter @cozomia/api dev -- worker  (worker; requires REDIS_URL)
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const entry = process.argv[2] === 'worker' ? 'dist/worker.js' : 'dist/main.js';
const tsc = createRequire(resolve(root, 'package.json')).resolve('typescript/bin/tsc');
const envFile = resolve(root, '../../.env');

const children = [
  spawn(process.execPath, [tsc, '-p', 'tsconfig.build.json', '--watch', '--preserveWatchOutput'], { cwd: root, stdio: 'inherit' }),
];

// Wait for the first compile before starting node.
const start = () => {
  if (!existsSync(resolve(root, entry))) return setTimeout(start, 500);
  const args = ['--watch-path=dist', ...(existsSync(envFile) ? [`--env-file=${envFile}`] : []), entry];
  children.push(spawn(process.execPath, args, { cwd: root, stdio: 'inherit' }));
};
setTimeout(start, 1500);

const stop = () => {
  for (const c of children) c.kill();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
