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
  // The dev server, not the production preview: `e2e/match.spec.ts` needs a live engine, and the
  // `/__engine` bridge is `apply: 'serve'` only (plan D2). `pnpm build` stays a separate gate.
  webServer: {
    // The bridge binary is built first: a cold run must not spend the engine's first request inside
    // a cargo build, and `cargo build` here is a no-op once the workspace is warm.
    command: 'cargo build -q --bin devbridge && pnpm dev --port 1421 --strictPort',
    url: 'http://127.0.0.1:1421',
    reuseExistingServer: true,
    timeout: 180_000,
  },
})
