// axe-core against every view in both themes. Lighthouse only sees the light
// default theme; contrast in the NODE theme is enforced here.
const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const { VIEWS, openView } = require('./views');

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

test.describe('axe', () => {
  // Layout-independent rules: desktop is enough, mobile adds no signal.
  test.skip(({ isMobile }) => isMobile, 'axe runs on the desktop projects');

  for (const view of VIEWS) {
    test(`a11y: ${view.name}`, async ({ page }) => {
      await openView(page, view);
      // Terminal window dots: 11px buttons with an 8px gap, a design decision
      // pinned by e2e/browser-smoke.js (same spacing as the knowledge graph
      // chrome). 24px targets would need a wider gap in both windows; open
      // decision, so only target-size is waived, and only for these dots.
      const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      const violations = results.violations
        .map((violation) => (violation.id === 'target-size'
          ? { ...violation, nodes: violation.nodes.filter((node) => !node.html.includes('terminal-dot')) }
          : violation))
        .filter((violation) => violation.nodes.length > 0);
      const summary = violations.map((violation) => ({
        rule: violation.id,
        impact: violation.impact,
        nodes: violation.nodes.slice(0, 5).map((node) => node.target.join(' ')),
        help: violation.helpUrl
      }));
      expect(summary, JSON.stringify(summary, null, 2)).toEqual([]);
    });
  }
});
