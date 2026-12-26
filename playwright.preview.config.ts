import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  timeout: 40_000,
  expect: { timeout: 12_000 },
  reporter: 'line',
  use: {
    baseURL: 'http://127.0.0.1:4173/courtmatch-analytics/',
    viewport: {width:1344,height:860},
    channel: 'chrome',
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
    navigationTimeout: 14_000,
  },
});
