// Every public view of the blog, rendered against the fixture content from
// prepare-root.js. Upstream services (search, knowledge graph, K8s status,
// analytics) are mocked so the screenshots do not depend on a running stack.

const FIXED_NOW = '2026-12-01T10:00:00.000Z';
const ARTICLE = '2026-11-02-visual-fixture-artikel';

const VIEWS = [
  { name: 'start', path: '/' },
  { name: 'artikel', path: `/posts/${ARTICLE}`, ready: '.mermaid svg, pre.mermaid svg' },
  { name: 'tag', path: '/tags/homelab' },
  { name: 'snippets', path: '/snippets/', ready: '#snippet-root *' },
  // The glossary grows with every new term: screenshot the viewport only.
  { name: 'glossar', path: '/glossary', fullPage: false },
  { name: 'wissensnetz', path: '/knowledge', ready: '[data-knowledge-ready="true"]' },
  { name: 'archiv', path: '/archive' },
  { name: 'suche', path: '/grep' },
  { name: '404', path: '/gibt-es-nicht', status: 404 },
  { name: 'about', path: '/about' },
  { name: 'impressum', path: '/impressum' },
  { name: 'datenschutz', path: '/datenschutz' },
  { name: 'status', path: '/status' }
];

const knowledgePayload = {
  embeddingModel: 'fixture',
  articles: [
    { slug: ARTICLE, title: 'Visual Fixture: Ein Artikel mit allem, was kaputtgehen kann', category: 'DevOps', tags: ['Kubernetes', 'Homelab', 'Testing'] },
    { slug: '2026-10-15-visual-fixture-kurz', title: 'Visual Fixture Kurz', category: 'Engineering', tags: ['Homelab', 'Linux'] },
    { slug: '2026-09-01-visual-fixture-ohne-cover', title: 'Visual Fixture ohne Cover', category: 'Security', tags: ['Linux', 'Security'] }
  ],
  edges: [
    { source: ARTICLE, target: '2026-10-15-visual-fixture-kurz', relationScore: 0.82 },
    { source: '2026-10-15-visual-fixture-kurz', target: '2026-09-01-visual-fixture-ohne-cover', relationScore: 0.71 }
  ],
  statistics: {
    words: 412,
    readingMinutes: 3,
    glossaryTerms: 4,
    averageWords: 137,
    busiestMonth: '2026-11',
    mostUsedGlossaryTerm: { term: 'Backup', count: 2 },
    publicationDays: [
      { date: '2026-09-01', count: 1, posts: [{ title: 'Visual Fixture ohne Cover', url: '/posts/2026-09-01-visual-fixture-ohne-cover' }] },
      { date: '2026-10-15', count: 1, posts: [{ title: 'Visual Fixture Kurz', url: '/posts/2026-10-15-visual-fixture-kurz' }] },
      { date: '2026-11-02', count: 1, posts: [{ title: 'Visual Fixture', url: `/posts/${ARTICLE}` }] }
    ]
  }
};

const statusPayload = {
  status: 'operational',
  environment: 'production',
  orchestrator: 'K3s',
  kubernetesApi: 'reachable',
  updatedAt: FIXED_NOW,
  workloads: [
    { name: 'blog', ready: 2, desired: 2, status: 'ready' },
    { name: 'search', ready: 1, desired: 1, status: 'ready' },
    { name: 'pdf', ready: 1, desired: 1, status: 'ready' }
  ],
  lastChaosExperiment: null
};

const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function installMocks(page) {
  await page.route('**/api/knowledge**', (route) => route.fulfill(json(knowledgePayload)));
  await page.route('**/api/kubernetes-status', (route) => route.fulfill(json(statusPayload)));
  await page.route('**/build-info.json', (route) => route.fulfill(json({ version: '0.0.0-visual' })));
  await page.route('**/api/analytics/**', (route) => route.fulfill(json({ views: 0, likes: 0, liked: false })));
  await page.route('**/api/search**', (route) => route.fulfill(json({
    results: [
      { slug: '2026-10-15-visual-fixture-kurz', title: 'Visual Fixture Kurz', score: 0.82 },
      { slug: '2026-09-01-visual-fixture-ohne-cover', title: 'Visual Fixture ohne Cover', score: 0.71 }
    ]
  })));
  await page.route('**/api/pdf/**', (route) => route.fulfill(json({ status: 'ready' })));
}

async function openView(page, view) {
  await page.clock.setFixedTime(new Date(FIXED_NOW));
  await installMocks(page);
  const response = await page.goto(view.path, { waitUntil: 'networkidle' });
  if ((response?.status() ?? 0) !== (view.status || 200)) {
    throw new Error(`${view.path} answered ${response?.status()}, expected ${view.status || 200}`);
  }
  if (view.ready) await page.locator(view.ready).first().waitFor({ state: 'attached', timeout: 15_000 });
  await page.evaluate(() => document.fonts.ready);
  // Scroll through once so lazy sections (article graph, reveal cards) initialise.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight / 2) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    window.scrollTo(0, 0);
  });
  // Lazy images: bring everything in, then wait until every image is decoded.
  await page.evaluate(async () => {
    document.querySelectorAll('img[loading="lazy"]').forEach((img) => { img.loading = 'eager'; });
    await Promise.all([...document.images].map((img) => (img.complete ? null : img.decode().catch(() => null))));
  });
  await page.waitForLoadState('networkidle');
}

// force-graph lays out with a random simulation: every canvas is masked.
const MASK = ['canvas'];

module.exports = { VIEWS, FIXED_NOW, MASK, openView };
