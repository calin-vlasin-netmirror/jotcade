import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = '0'
}

const port = Number(process.env.JOTCADE_TEST_PORT || 4175)
const baseURL = 'http://127.0.0.1:' + port
export default defineConfig({
  testDir: 'e2e',
  workers: 3,
  fullyParallel: true,
  forbidOnly: true,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port ' + port + ' --strictPort',
    url: baseURL, reuseExistingServer: false,
  },
  projects: [
    { name: 'Desktop', use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } } },
    { name: 'Phone', testMatch: /play\.spec\.ts/, use: {
      browserName: 'webkit', hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 },
    } },
    { name: 'Tablet', testMatch: /play\.spec\.ts/, use: {
      browserName: 'chromium', hasTouch: true, isMobile: true, viewport: { width: 820, height: 1180 },
    } },
    { name: 'Firefox', testMatch: /play\.spec\.ts/, use: {
      browserName: 'firefox', viewport: { width: 1280, height: 800 },
    } },
  ],
})
