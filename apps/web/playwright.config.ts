import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
    serviceWorkers: 'block',
    // A software clock instead of the sound card: a hung system audio must not fail the tests.
    launchOptions: { args: ['--disable-audio-output'] },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Test the production bundle: the AudioWorklet is built as a separate chunk there.
  webServer: [
    {
      command: 'pnpm build && pnpm preview --port 4173 --strictPort',
      url: 'http://localhost:4173',
      env: { API_URL: 'http://localhost:3199' },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      // The real API on an in-process Postgres, without a language model.
      command: 'pnpm --filter @tonelab/api e2e-server',
      url: 'http://localhost:3199/health',
      reuseExistingServer: !process.env.CI,
    },
  ],
});
