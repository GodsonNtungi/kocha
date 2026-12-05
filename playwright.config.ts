import { defineConfig, devices } from '@playwright/test'

try {
  process.loadEnvFile('.env.local')
} catch {
  // CI writes .env.local with npm run env:local; without it the tests that need keys fail clearly
}

const port = 3100

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: true,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] }, grep: /@phone/ },
  ],
  webServer: {
    command: `npm run build && npx next start -p ${port}`,
    url: `http://localhost:${port}`,
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
    // e2e always uses the offline coach: deterministic and free
    env: { LLM_PROVIDER: 'fake', FAKE_STREAM_DELAY_MS: '0', ADMIN_EMAILS: 'admin@kocha.test', USER_PER_MINUTE_CAP: '6', GLOBAL_DAILY_BUDGET_USD: '1000', GUEST_DAILY_MESSAGE_CAP: '3' },
  },
})
