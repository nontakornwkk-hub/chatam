import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/server.ts',
  fullyParallel: true,
  workers: 3,
  timeout: 30_000,
  expect: { timeout: 6_000 },
  reporter: 'line',
  use: { actionTimeout: 6_000, locale: 'th-TH', timezoneId: 'Asia/Bangkok', viewport: { width: 1280, height: 800 }, screenshot: 'only-on-failure' },
});
