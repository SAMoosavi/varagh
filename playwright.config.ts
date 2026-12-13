import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  reporter: 'list',
  // System Chrome only: no downloaded browser (no network install at test time).
  use: {
    baseURL: 'http://127.0.0.1:1421',
    channel: 'chrome',
    viewport: { width: 360, height: 640 },
    deviceScaleFactor: 2,
  },
  webServer: {
    command: 'pnpm build && pnpm preview --port 1421 --strictPort',
    url: 'http://127.0.0.1:1421',
    reuseExistingServer: true,
    timeout: 180_000,
  },
})
