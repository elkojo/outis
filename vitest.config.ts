import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __SITE_URL__: JSON.stringify('https://example.github.io/outis/') },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
