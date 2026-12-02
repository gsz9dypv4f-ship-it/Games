import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    projects: [
      { test: { name: 'unit', environment: 'node', include: ['packages/**/*.test.ts', 'apps/**/*.test.ts', 'scripts/**/*.test.ts'], exclude: ['apps/chaos-relay/test/**', '**/node_modules/**'] } },
      // each relay test file starts its own local Cloudflare runtime: one at a time, so a
      // small CI machine isn't running three of them at once
      { test: { name: 'relay', environment: 'node', include: ['apps/chaos-relay/test/**/*.test.ts'], fileParallelism: false, testTimeout: 30_000 } },
    ],
  },
});
