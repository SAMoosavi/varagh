import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Unit tests only; e2e/shell.spec.ts is owned by Playwright.
    include: ['src/**/*.test.ts'],
  },
})
