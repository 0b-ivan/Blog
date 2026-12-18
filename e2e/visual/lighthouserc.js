// Lighthouse CI budgets, hard thresholds: a PR below them turns red.
// Lighthouse sees only the light default theme; axe (a11y.spec.js) covers NODE.
// Mobile preset with simulated throttling (Lighthouse default), median of 3 runs.
const root = process.env.VISUAL_ROOT || '/tmp/kernel-notes-visual-root';
const port = Number(process.env.LIGHTHOUSE_PORT || 8092);
const base = `http://127.0.0.1:${port}`;

module.exports = {
  ci: {
    collect: {
      startServerCommand: `PORT=${port} node "${root}/app.js"`,
      startServerReadyPattern: 'listening on',
      url: [
        `${base}/`,
        `${base}/posts/2026-11-02-visual-fixture-artikel`,
        `${base}/tags/homelab`,
        `${base}/glossary`,
        `${base}/archive`,
        `${base}/about`
      ],
      numberOfRuns: 3,
      settings: {
        chromeFlags: '--headless=new --no-sandbox --disable-dev-shm-usage',
        onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
        // Only the terminal window dots fail it (see a11y.spec.js); axe still
        // checks target-size for every other control.
        skipAudits: ['target-size'],
        locale: 'de'
      }
    },
    assert: {
      // Measured 2026-12-18 on fixture content (mobile, simulated 4G):
      // CLS ~0, a11y 1.0, perf 0.84-0.87 on start/article (LCP ~4 s locally,
      // ~4.8 s on GitHub runners), else 0.96-1.
      // Performance/LCP are a ratchet, not the goal: raise them as LCP improves.
      assertMatrix: [
        {
          matchingUrlPattern: '.*',
          assertions: {
            'categories:performance': ['error', { minScore: 0.8, aggregationMethod: 'median-run' }],
            'categories:accessibility': ['error', { minScore: 1, aggregationMethod: 'pessimistic' }],
            'categories:best-practices': ['error', { minScore: 0.95, aggregationMethod: 'median-run' }],
            'cumulative-layout-shift': ['error', { maxNumericValue: 0.05, aggregationMethod: 'pessimistic' }],
            'largest-contentful-paint': ['error', { maxNumericValue: 5500, aggregationMethod: 'median-run' }],
            'total-blocking-time': ['error', { maxNumericValue: 300, aggregationMethod: 'median-run' }],
            'color-contrast': ['error', { minScore: 1 }],
            'unsized-images': ['error', { minScore: 1 }]
          }
        },
        {
          // Tag pages are noindex on purpose (seo-server.js): SEO only for indexable pages.
          matchingUrlPattern: '^(?!.*/tags/).*$',
          assertions: {
            'categories:seo': ['error', { minScore: 0.9, aggregationMethod: 'median-run' }]
          }
        }
      ]
    },
    upload: {
      target: 'filesystem',
      outputDir: './.lighthouseci'
    }
  }
};
