import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __SITE_URL__: JSON.stringify('https://example.github.io/outis/') },
  // Some tests run the real model, which takes longer than 5 s when the computer is busy.
  test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 30_000 },
});
