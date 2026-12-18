const { test, expect } = require('@playwright/test');
const { VIEWS, MASK, openView } = require('./views');

for (const view of VIEWS) {
  test(`visual: ${view.name}`, async ({ page }) => {
    await openView(page, view);
    await expect(page).toHaveScreenshot(`${view.name}.png`, {
      fullPage: view.fullPage !== false,
      mask: [...MASK, ...(view.mask || [])].map((selector) => page.locator(selector))
    });
  });
}

// The theme is driven by prefers-color-scheme in the dark projects. Guard
// against a project silently rendering the wrong theme.
test('theme follows the project colour scheme', async ({ page }, testInfo) => {
  await openView(page, VIEWS[0]);
  const theme = await page.locator('html').getAttribute('data-theme');
  expect(theme).toBe(testInfo.project.name.endsWith('dunkel') ? 'node' : 'light');
});
