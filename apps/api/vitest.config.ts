import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC is required: esbuild does not emit decorator metadata, which Nest DI depends on.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['src/**/*.spec.ts', 'test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
