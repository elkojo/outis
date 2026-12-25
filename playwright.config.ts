import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/browser',
  // The built site only works at the address in its security policy, so all tests share one server and one port.
  workers: 1,
  reporter: 'list',
  timeout: 30_000,
  use: { channel: 'chrome', baseURL: 'http://localhost:4173/outis/' },
});
