import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Read workspace packages from source, so tests never need a build first.
  ssr: { resolve: { conditions: ['@krikbuzz/source', 'module', 'node', 'development'] } },
  test: {
    name: 'server',
    environment: 'node',
    // Many tests use a real database, Redis and network, which slow down on busy machines.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
  },
});
