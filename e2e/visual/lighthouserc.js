// Lighthouse CI budgets, hard thresholds: a PR below them turns red.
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
        locale: 'de'
      }
    },
    assert: {
      assertions: {
        'categories:performance': ['error', { minScore: 0.9, aggregationMethod: 'median-run' }],
        'categories:accessibility': ['error', { minScore: 1, aggregationMethod: 'pessimistic' }],
        'categories:best-practices': ['error', { minScore: 0.95, aggregationMethod: 'median-run' }],
        'categories:seo': ['error', { minScore: 0.9, aggregationMethod: 'median-run' }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.05, aggregationMethod: 'pessimistic' }],
        'largest-contentful-paint': ['error', { maxNumericValue: 2500, aggregationMethod: 'median-run' }],
        'total-blocking-time': ['error', { maxNumericValue: 200, aggregationMethod: 'median-run' }],
        'color-contrast': ['error', { minScore: 1 }],
        'unsized-images': ['error', { minScore: 1 }]
      }
    },
    upload: {
      target: 'filesystem',
      outputDir: './.lighthouseci'
    }
  }
};
