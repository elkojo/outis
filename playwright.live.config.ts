import { defineConfig } from '@playwright/test';

/** Tests the published site: OUTIS_SITE=https://elkojo.github.io/Outis/ npm run test:live */
export default defineConfig({
  testDir: 'tests/live',
  workers: 1,
  reporter: 'list',
  timeout: 120_000,
  use: { channel: 'chrome', locale: 'cs-CZ', baseURL: process.env.OUTIS_SITE ?? 'https://elkojo.github.io/Outis/' },
});
