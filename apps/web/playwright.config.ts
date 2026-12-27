import { defineConfig, devices } from '@playwright/test';

/** Real journeys in a real browser, against a running production build. */
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: process.env.CI !== undefined,
  workers: 4,
  timeout: 60_000,
  // The match bowls a ball every 2.3 seconds, and AI answers can take a few seconds.
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: {
    baseURL: process.env.E2E_URL ?? 'http://localhost:8080',
    // Installed on most computers and on GitHub's machines, so there is nothing to download.
    channel: 'chrome',
    contextOptions: { reducedMotion: 'reduce' },
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'], channel: 'chrome' } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
  ],
});
