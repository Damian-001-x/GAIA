import { defineConfig, devices } from '@playwright/test';

/**
 * Browser E2E suite (OMN-121, spec §20 #13 / §19.2 vertical slice).
 * Runs against the production build via `vite preview` — no Supabase env is
 * present in CI, so persistence is the local-browser path (the same code path
 * used offline). Run locally: `npm run test:e2e` (installs its own server).
 */
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4173',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
