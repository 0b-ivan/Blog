// Visual regression + axe. Baselines are only valid for the pinned Playwright
// container (see README.md): fonts and antialiasing differ between hosts.
const { defineConfig } = require('@playwright/test');

const port = Number(process.env.VISUAL_PORT || 8091);
const root = process.env.VISUAL_ROOT || '/tmp/kernel-notes-visual-root';

const desktop = { viewport: { width: 1280, height: 800 } };
const mobile = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };

module.exports = defineConfig({
  testDir: __dirname,
  testMatch: ['visual.spec.js', 'a11y.spec.js'],
  snapshotPathTemplate: '{testDir}/__screenshots__/{projectName}/{arg}{ext}',
  outputDir: process.env.VISUAL_OUTPUT || '/tmp/kernel-notes-visual-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never', outputFolder: process.env.VISUAL_REPORT || '/tmp/kernel-notes-visual-report' }]]
    : [['list']],
  expect: {
    toHaveScreenshot: {
      animations: 'disabled',
      caret: 'hide',
      scale: 'css',
      // Absorbs subpixel antialiasing noise, still catches a moved block or a wrong colour.
      maxDiffPixelRatio: 0.002,
      threshold: 0.2
    }
  },
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    browserName: 'chromium',
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    trace: 'off'
  },
  projects: [
    { name: 'desktop-hell', use: { ...desktop, colorScheme: 'light' } },
    { name: 'desktop-dunkel', use: { ...desktop, colorScheme: 'dark' } },
    { name: 'mobil-hell', use: { ...mobile, colorScheme: 'light' } },
    { name: 'mobil-dunkel', use: { ...mobile, colorScheme: 'dark' } }
  ],
  webServer: {
    command: `node "${root}/app.js"`,
    cwd: root,
    url: `http://127.0.0.1:${port}/healthz`,
    env: { PORT: String(port), NODE_ENV: 'production' },
    reuseExistingServer: !process.env.CI,
    timeout: 60_000
  }
});
