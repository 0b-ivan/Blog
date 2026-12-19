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

// Im Dunkelmodus zeigen Fotos Dots/Graustufen; in der Bildansicht (Klick)
// muss das farbige Original erscheinen, nicht wieder der Dunkelmodus-Zwilling.
test('lightbox shows the coloured original in dark mode', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.endsWith('dunkel'), 'nur Dunkelmodus');
  await openView(page, VIEWS.find((view) => view.name === 'artikel'));
  const photo = page.locator('.terminal-content img[data-ascii-src]').first();
  await photo.scrollIntoViewIfNeeded();
  await expect(photo).toHaveAttribute('src', /\/ascii\//);
  await photo.click();
  // medium-zoom legt erst einen Klon der Vorschau, dann das Original darüber.
  const zoomed = page.locator('body > img.medium-zoom-image--opened').last();
  await expect(zoomed).not.toHaveAttribute('src', /\/ascii\//, { timeout: 5000 });
  await expect(page.locator('body > img.medium-zoom-image--opened')).toHaveCount(2);
  expect(await zoomed.evaluate((img) => window.getComputedStyle(img).filter)).toBe('none');
});
