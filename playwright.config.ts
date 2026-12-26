import { defineConfig } from '@playwright/test'

const port = 4173
const ci = Boolean(process.env.CI)

/**
 * Browser tests run against the production build served by `vite preview`.
 * Touch is emulated by Chromium. Nothing here runs on a physical phone.
 */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  // Reference images are rendered only in the Playwright Linux container, so one set serves local and CI runs.
  snapshotPathTemplate: '{testDir}/screenshots/{arg}{ext}',
  fullyParallel: true,
  forbidOnly: ci,
  retries: 0,
  // WebGL is drawn on the CPU, so more workers only slow each other down.
  workers: 2,
  // Software WebGL is slow: the longest normal test takes under a minute in CI, so allow twice that. No retries.
  timeout: 120_000,
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : 'list',
  expect: {
    timeout: 10_000,
    toHaveScreenshot: { animations: 'disabled', caret: 'hide', scale: 'css' },
  },
  use: {
    baseURL: `http://localhost:${port}`,
    browserName: 'chromium',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Headless Chromium draws WebGL in software. These flags keep it on in every environment.
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  projects: [
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } },
    { name: 'desktop', testIgnore: '**/look.e2e.ts', use: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 } },
  ],
  webServer: {
    // The test build includes a hook to open plays of any size (src/main.tsx). The shipped build does not.
    command: `npm run build && npm run preview -- --port ${port} --strictPort`,
    env: { VITE_TEST_HOOKS: '1' },
    url: `http://localhost:${port}`,
    reuseExistingServer: !ci,
    timeout: 180_000,
  },
})
