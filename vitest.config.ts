import { defineConfig } from 'vitest/config';

/**
 * Vitest config kept separate from vite.config.ts (avoids the dual-Vite
 * plugin type clash). Playwright specs under tests/e2e run in a real
 * browser in CI and must never be collected here.
 */
export default defineConfig({
  test: {
    exclude: ['**/node_modules/**', '**/dist/**', 'tests/e2e/**'],
  },
});
