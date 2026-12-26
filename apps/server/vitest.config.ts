import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Read workspace packages from source, so tests never need a build first.
  ssr: { resolve: { conditions: ['@krikbuzz/source', 'module', 'node', 'development'] } },
  test: {
    name: 'server',
    environment: 'node',
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
  },
});
