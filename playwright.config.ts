import { defineConfig, devices } from '@playwright/test';

// Smoke-suite scale: one project, one journey file per surface, no retries
// locally (a flaky smoke test is a finding, not noise). Tests run against the
// true production artifact (single-file build) via `vite preview`, not the dev
// server.
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173'
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173/',
    reuseExistingServer: !process.env.CI
  }
});
