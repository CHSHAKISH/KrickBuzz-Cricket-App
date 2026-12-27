import { defineConfig } from 'vitest/config';

/** Tests a running server from outside. Not part of `npm test`, which needs no server. */
export default defineConfig({
  test: {
    name: 'contract',
    environment: 'node',
    include: ['contract/**/*.test.ts'],
    // Some tests wait for a whole over of the live match.
    testTimeout: 90_000,
    hookTimeout: 60_000,
    // Groups of tests do not depend on each other, so they can wait at the same time.
    fileParallelism: true,
  },
});
