const express = require('express');
const fs = require('node:fs/promises');
const path = require('node:path');
const { URL } = require('node:url');
const { analyticsServiceTarget } = require('./lib/analytics-target');
const legacy = require('./server');
const { aggregateBlogStatistics } = require('./lib/blog-statistics');
const { sanitizedKubernetesStatus } = require('./lib/kubernetes-status');

const root = __dirname;
const nodeModules = path.join(root, 'node_modules');

const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "base-uri 'self'",
    "connect-src 'self'",
    "font-src 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "img-src 'self' data: blob:",
    "object-src 'none'",
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "worker-src 'self' blob:"
  ].join('; '),
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=(), payment=(), usb=()',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY'
};

const BLOCKED_PATHS = [
  /^\/node_modules(?:\/|$)/,
  /^\/\.git(?:\/|$)/,
  /^\/\.github(?:\/|$)/,
  /^\/\.data(?:\/|$)/,
  /^\/config(?:\/|$)/,
  /^\/e2e(?:\/|$)/,
  /^\/rag(?:\/|$)/,
  /^\/tests(?:\/|$)/,
  /^\/scripts(?:\/|$)/,
  /^\/post-history(?:\/|$)/,
  /^\/package(?:-lock)?\.json$/,
  /^\/(?:app|server)\.js$/,
  /^\/enhanced-server\.js$/,
  /^\/privacy-server\.js$/,
  /^\/analytics-server\.js$/,
  /^\/Dockerfile(?:\.(?:search|status|chaos))?$/,
  /^\/(?:status-monitor|chaos-monkey)(?:\/|$)/,
  /^\/docker-compose(?:\.[^/]+)?\.ya?ml$/,
  /^\/eslint\.config\.cjs$/,
  /^\/VERSION$/,
  /^\/posts\/.*\.md$/,
  /^\/archive\/.*\.md$/
];

// One footer for every view: the same links in the same order, whatever the
// page template brought along (Startseite, relative impressum.html, ...).
const FOOTER_META_LINKS = [
  '<a href="/archive">Archiv</a>',
  '<a href="/rss.xml">RSS</a>',
  '<a href="/about">About</a>',
  '<a href="/datenschutz">Datenschutz</a>',
  '<a href="/impressum">Impressum</a>'
].join('\n        ');

const META_LINK_PATTERN = /\s*<a\b[^>]*href="(?:#about|\/#about|index\.html#about|\/about|about\.html|\/datenschutz|datenschutz\.html|\/impressum|impressum\.html)"[^>]*>(?:About|Datenschutz|Impressum)<\/a>/gi;
const GREP_TRIGGER = '<button type="button" class="kernel-grep-nav-trigger" data-kernel-grep-trigger aria-label="Kernel Grep öffnen" title="Kernel Grep (⌘K)"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="6.5"></circle><path d="m16 16 4.5 4.5"></path></svg></button>';
const STATUS_LINK = '<a href="/status">Status</a>';

function stripExternalFontLinks(html) {
  return html
    .replace(/\s*<link\s+rel="preconnect"\s+href="https:\/\/fonts\.googleapis\.com"\s*\/?>/g, '')
    .replace(/\s*<link\s+rel="preconnect"\s+href="https:\/\/fonts\.gstatic\.com"[^>]*>/g, '')
    .replace(/\s*<link\s+href="https:\/\/fonts\.googleapis\.com\/css2[^>]*>/g, '');
}

// Vendor files are served immutable for a year under fixed paths, so a
// dependency upgrade must change the URL: otherwise browsers and the CDN keep
// the old file (mermaid 11 kept rendering after the switch to 13, and its
// cached entry mixed with new chunks into "Syntax error in text").
function vendorVersion(name) {
  try {
    return JSON.parse(require('node:fs').readFileSync(path.join(nodeModules, name, 'package.json'), 'utf8')).version;
  } catch {
    return 'dev';
  }
}

const VENDOR_VERSIONS = {
  mermaid: vendorVersion('mermaid'),
  mediumZoom: vendorVersion('medium-zoom'),
  highlight: vendorVersion('@highlightjs/cdn-assets'),
  markdownIt: vendorVersion('markdown-it')
};

function localizeBrowserDependencies(html) {
  return stripExternalFontLinks(html)
    .replaceAll(
      'https://cdn.jsdelivr.net/npm/medium-zoom@1.1.0/dist/medium-zoom.min.js',
      `/vendor/medium-zoom/medium-zoom.min.js?v=${VENDOR_VERSIONS.mediumZoom}`
    )
    .replaceAll(
      'https://cdn.jsdelivr.net/npm/mermaid@13/dist/mermaid.esm.min.mjs',
      // Chunks imported by this entry are content-hashed, so the entry is the
      // only file that needs the version.
      `/vendor/mermaid/mermaid.esm.min.mjs?v=${VENDOR_VERSIONS.mermaid}`
    )
    .replaceAll(
      'https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.11.1/build/styles/github-dark.min.css',
      `/vendor/highlight/styles/github-dark.min.css?v=${VENDOR_VERSIONS.highlight}`
    )
    .replaceAll(
      'https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.11.1/build/highlight.min.js',
      `/vendor/highlight/highlight.min.js?v=${VENDOR_VERSIONS.highlight}`
    )
    .replaceAll(
      '/node_modules/markdown-it/dist/browser/markdown-it.umd.min.js',
      `/vendor/markdown-it/markdown-it.umd.min.js?v=${VENDOR_VERSIONS.markdownIt}`
    );
}

function localizeClientScript(source) {
  return source
    .replaceAll(
      'https://cdn.jsdelivr.net/npm/force-graph@1.51.4/dist/force-graph.min.js',
      '/vendor/force-graph/force-graph.min.js'
    )
    .replaceAll(
      'https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@${SNIPPET_HIGHLIGHT_VERSION}/build/styles/github-dark.min.css',
      '/vendor/highlight/styles/github-dark.min.css'
    )
    .replaceAll(
      'https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@${SNIPPET_HIGHLIGHT_VERSION}/build/highlight.min.js',
      '/vendor/highlight/highlight.min.js'
    );
}

function stripMetaLinks(fragment) {
  return fragment.replace(META_LINK_PATTERN, '');
}

function addStatusNavigation(html) {
  return html.replace(
    /(<nav\b[^>]*class="[^"]*\bmain-nav\b[^"]*"[^>]*>)([\s\S]*?)(<\/nav>)/gi,
    (_match, openingTag, navigation, closingTag) => {
      const content = navigation
        .replace(/\s*<a\b[^>]*href="\/status\/?"[^>]*>Status<\/a>/gi, '')
        .trimEnd();

      return `${openingTag}${content}\n        ${STATUS_LINK}\n      ${closingTag}`;
    }
  );
}

// Snippets, Glossar and Wissensnetz are three views of the same knowledge
// base: one "Wissen" entry in the nav (a disclosure menu on wide screens,
// the plain links inline once the nav wraps on small screens).
const KNOWLEDGE_LINKS = ['/snippets/', '/glossary', '/knowledge'];

function groupKnowledgeNavigation(html) {
  return html.replace(
    /(<nav\b[^>]*class="[^"]*\bmain-nav\b[^"]*"[^>]*>)([\s\S]*?)(<\/nav>)/gi,
    (match, openingTag, navigation, closingTag) => {
      if (navigation.includes('data-nav-group')) return match;
      const links = KNOWLEDGE_LINKS.map((href) => {
        const pattern = new RegExp(`\\s*<a\\b[^>]*href="${href.replace(/[/]/g, '\\/')}"[^>]*>[^<]*<\\/a>`, 'i');
        return (navigation.match(pattern) || [])[0] || '';
      });
      if (links.some((link) => !link)) return match;
      let rest = navigation;
      for (const link of links) rest = rest.replace(link, '');
      const group = '\n        <div class="nav-group" data-nav-group>'
        + '<button type="button" class="nav-group__toggle" aria-expanded="false" aria-controls="nav-group-wissen">Wissen</button>'
        + `<div class="nav-group__menu" id="nav-group-wissen">${links.map((link) => link.trim()).join('')}</div>`
        + '</div>';
      // The group takes the place of the first knowledge link (after Themen).
      const anchor = rest.match(/<a\b[^>]*href="\/#topics"[^>]*>[^<]*<\/a>/i);
      const grouped = anchor ? rest.replace(anchor[0], `${anchor[0]}${group}`) : `${group}${rest}`;
      return `${openingTag}${grouped}${closingTag}`;
    }
  );
}

function addGrepNavigation(html) {
  return html.replace(
    /(<nav\b[^>]*class="[^"]*\bmain-nav\b[^"]*"[^>]*>)([\s\S]*?)(<\/nav>)/gi,
    (_match, openingTag, navigation, closingTag) => {
      const content = navigation
        .replace(/\s*<a\b[^>]*href="\/grep\/?"[^>]*>Grep<\/a>/gi, '')
        .replace(/\s*<button\b[^>]*data-kernel-grep-trigger[^>]*>[\s\S]*?<\/button>/gi, '')
        .trimEnd();

      return `${openingTag}${content}\n        ${GREP_TRIGGER}\n      ${closingTag}`;
    }
  );
}

function addKernelGrepAssets(html) {
  let output = html;
  if (!/href="\/assets\/css\/kernel-grep-overlay\.css"/i.test(output)) {
    output = output.replace(
      '</head>',
      '    <link rel="stylesheet" href="/assets/css/kernel-grep-overlay.css" />\n  </head>'
    );
  }
  if (!/src="\/assets\/kernel-grep-overlay\.js"/i.test(output)) {
    output = output.replace(
      '</body>',
      '    <script src="/assets/kernel-grep-overlay.js" defer></script>\n  </body>'
    );
  }
  return output;
}

function addNavigationCueAssets(html) {
  if (/src="\/assets\/nav-scroll-cue\.js"/i.test(html)) {
    return html;
  }

  return html.replace(
    '</body>',
    '    <script src="/assets/nav-scroll-cue.js" defer></script>\n  </body>'
  );
}

function moveMetaNavigationToFooter(html) {
  let output = html.replace(
    /(<nav\b[^>]*class="[^"]*\bmain-nav\b[^"]*"[^>]*>)([\s\S]*?)(<\/nav>)/gi,
    (_match, openingTag, navigation, closingTag) => `${openingTag}${stripMetaLinks(navigation)}${closingTag}`
  );

  output = output
    .replace(/\s*<p><a class="read-more" href="\/datenschutz">Zum Datenschutz<\/a><\/p>/gi, '')
    .replace(/\s*<p><a class="read-more" href="\/impressum">Zum Impressum<\/a><\/p>/gi, '');

  let footerFound = false;
  output = output.replace(
    /(<footer\b[^>]*class="[^"]*\bsite-footer\b[^"]*"[^>]*>)([\s\S]*?)(<\/footer>)/gi,
    (_match, openingTag, footerContent, closingTag) => {
      footerFound = true;
      const cleanedFooter = stripMetaLinks(footerContent);

      if (/class="[^"]*\bfooter-links\b[^"]*"/i.test(cleanedFooter)) {
        const withMetaLinks = cleanedFooter.replace(
          /(<div\b[^>]*class="[^"]*\bfooter-links\b[^"]*"[^>]*>)([\s\S]*?)(<\/div>)/i,
          (_linksMatch, linksOpeningTag, _links, linksClosingTag) =>
            `${linksOpeningTag}\n        ${FOOTER_META_LINKS}\n      ${linksClosingTag}`
        );
        return `${openingTag}${withMetaLinks}${closingTag}`;
      }

      return `${openingTag}${cleanedFooter}\n      <div class="footer-links">\n        ${FOOTER_META_LINKS}\n      </div>\n    ${closingTag}`;
    }
  );

  if (!footerFound) {
    output = output.replace(
      '</body>',
      `    <footer class="site-footer">\n      <p>© 2026 Kernel Notes</p>\n      <div class="footer-links">\n        ${FOOTER_META_LINKS}\n      </div>\n    </footer>\n  </body>`
    );
  }

  return output;
}

function addPrivacyNavigation(html) {
  return moveMetaNavigationToFooter(html);
}

function hardenHtml(html) {
  return addNavigationCueAssets(
    addKernelGrepAssets(
      moveMetaNavigationToFooter(
        groupKnowledgeNavigation(addGrepNavigation(addStatusNavigation(localizeBrowserDependencies(html))))
      )
    )
  );
}

function vendorStatic(relativePath) {
  return express.static(path.join(nodeModules, relativePath), {
    fallthrough: false,
    index: false,
    immutable: true,
    maxAge: '365d'
  });
}

async function sendStaticPage(res, fileName) {
  const html = await fs.readFile(path.join(root, fileName), 'utf8');
  res.html(html);
}

const STATIC_PAGES = [
  [['/knowledge', '/knowledge/'], 'index.html', 'Could not load knowledge network'],
  [['/', '/index.html'], 'index.html', 'Could not load page'],
  [['/sources', '/sources.html'], 'sources.html', 'Could not load sources page'],
  [['/about', '/about.html'], 'about.html', 'Could not load about page'],
  [['/status', '/status.html'], 'status.html', 'Could not load status page'],
  [['/analytics', '/analytics.html'], 'analytics.html', 'Could not load analytics page'],
  [['/grep', '/grep.html'], 'grep.html', 'Could not load Kernel Grep'],
  [['/impressum', '/impressum.html'], 'impressum.html', 'Could not load legal notice'],
  [['/snippets', '/snippets/', '/snippets/index.html'], path.join('snippets', 'index.html'), 'Could not load snippets'],
  [['/datenschutz', '/datenschutz.html'], 'datenschutz.html', 'Could not load privacy notice']
];

function securityHeaders(_req, res, next) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    res.setHeader(name, value);
  }
  res.removeHeader('X-Powered-By');
  next();
}

async function sendLocalizedScript(res, fileName) {
  const source = await fs.readFile(path.join(root, fileName), 'utf8');
  res.type('application/javascript').send(localizeClientScript(source));
}

function normalizedSearchLimit(value) {
  return Math.min(12, Math.max(1, Number(value) || 8));
}

function normalizedGraphLimit(value) {
  return Math.min(8, Math.max(1, Number(value) || 4));
}

function searchServiceTarget(pathname) {
  const target = new URL(process.env.SEARCH_SERVICE_URL || 'http://search:8090/search');
  target.pathname = pathname;
  target.search = '';
  return target;
}

async function sendAnalyticsEvent(payload) {
  try {
    await fetch(analyticsServiceTarget('/event'), {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(2500)
    });
  } catch (error) {
    console.error('Analytics event unavailable:', error.message || error);
  }
}

async function proxyAnalytics(method, pathname, res, body, headers = {}) {
  try {
    const target = analyticsServiceTarget(pathname);
    const options = {
      method,
      headers: { Accept: 'application/json', ...headers },
      signal: AbortSignal.timeout(5000)
    };
    if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    const upstream = await fetch(target, options);
    const payload = await upstream.text();
    res.set('Cache-Control', 'no-store');
    res.status(upstream.status).type('application/json').send(payload);
  } catch (error) {
    console.error('Analytics upstream unavailable:', error.message || error);
    res.set('Cache-Control', 'no-store');
    res.status(503).json({ error: 'Analytics is temporarily unavailable' });
  }
}

async function proxyKernelGrep(queryValue, limitValue, res, sourceValue = 'system') {
  const query = String(queryValue || '').trim();
  if (query.length < 2 || query.length > 300) {
    res.status(400).json({ error: 'q must contain between 2 and 300 characters' });
    return;
  }

  try {
    const target = searchServiceTarget('/search');
    target.searchParams.set('q', query);
    target.searchParams.set('limit', String(normalizedSearchLimit(limitValue)));
    const upstream = await fetch(target, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(20_000)
    });
    const payload = await upstream.text();
    const source = ['grep-page', 'grep-overlay'].includes(sourceValue) ? sourceValue : 'system';
    if (upstream.ok && source !== 'system') {
      try {
        const parsed = JSON.parse(payload);
        void sendAnalyticsEvent({
          type: 'search',
          query,
          resultCount: Array.isArray(parsed.results) ? parsed.results.length : 0,
          source
        });
      } catch (_error) {
        // Search response remains authoritative even if analytics cannot parse it.
      }
    }
    res.status(upstream.status).type('application/json').send(payload);
  } catch (error) {
    console.error('Kernel Grep upstream unavailable:', error.message || error);
    res.status(503).json({ error: 'Kernel Grep is temporarily unavailable' });
  }
}

// Optional: Failover-Verlauf vom Tracker auf Hetzner (über WireGuard). Fehlt der
// Dienst oder ist er nicht erreichbar, bleibt der Statusblock einfach weg.
async function fetchFailoverStatus() {
  const url = process.env.FAILOVER_STATUS_URL;
  if (!url) return null;
  try {
    const upstream = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(1500)
    });
    return upstream.ok ? await upstream.json() : null;
  } catch (_error) {
    return null;
  }
}

async function proxyKubernetesStatus(res) {
  try {
    const target = new URL(process.env.STATUS_SERVICE_URL || 'http://kube-status:8080/status');
    const upstream = await fetch(target, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000)
    });
    const payload = await upstream.json();
    if (!upstream.ok) {
      throw new Error(`status service returned HTTP ${upstream.status}`);
    }
    if (!payload.failover) {
      const failover = await fetchFailoverStatus();
      if (failover) payload.failover = failover;
    }
    res.set('Cache-Control', 'no-store');
    res.status(200).json(sanitizedKubernetesStatus(payload));
  } catch (error) {
    console.error('Kubernetes status upstream unavailable:', error.message || error);
    res.set('Cache-Control', 'no-store');
    res.status(503).json(sanitizedKubernetesStatus({
      status: 'unavailable',
      kubernetesApi: 'unreachable',
      workloads: []
    }));
  }
}

async function proxyKnowledgeGraph(limitValue, res) {
  try {
    const target = searchServiceTarget('/graph/all');
    target.searchParams.set('limit', String(normalizedGraphLimit(limitValue)));
    const upstream = await fetch(target, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(20_000)
    });
    const payload = await upstream.json();
    if (!upstream.ok) {
      res.status(upstream.status).json(payload);
      return;
    }
    const posts = await legacy.readPosts(path.join(root, 'posts'));
    res.status(upstream.status).json({
      ...payload,
      statistics: aggregateBlogStatistics(posts)
    });
  } catch (error) {
    console.error('Global knowledge graph upstream unavailable:', error.message || error);
    res.status(503).json({ error: 'Global knowledge graph is temporarily unavailable' });
  }
}

// Vendor assets, API proxies and static pages. Security headers and the
// HTML hardening transform are wired up by the composition root (app.js).
function registerRoutes(app) {
  app.use('/vendor/markdown-it', vendorStatic('markdown-it/dist/browser'));
  app.use('/vendor/force-graph', vendorStatic('force-graph/dist'));
  app.use('/vendor/medium-zoom', vendorStatic('medium-zoom/dist'));
  app.use('/vendor/mermaid', vendorStatic('mermaid/dist'));
  app.use('/vendor/highlight', vendorStatic('@highlightjs/cdn-assets'));

  app.post('/api/search', async (req, res) => {
    await proxyKernelGrep(req.body?.q, req.body?.limit, res, req.body?.source);
  });

  app.get('/api/search', async (req, res) => {
    await proxyKernelGrep(req.query.q, req.query.limit, res, 'system');
  });

  app.post('/api/analytics/event', async (req, res) => {
    await proxyAnalytics('POST', '/event', res, req.body || {});
  });

  app.get('/api/analytics/article/:slug', async (req, res) => {
    await proxyAnalytics('GET', `/article/${encodeURIComponent(req.params.slug)}`, res);
  });

  app.post('/api/analytics/like/:slug', async (req, res) => {
    await proxyAnalytics('POST', `/like/${encodeURIComponent(req.params.slug)}`, res, {});
  });

  app.get('/api/analytics/summary', async (req, res) => {
    const days = Math.max(1, Math.min(90, Number.parseInt(req.query.days || '30', 10) || 30));
    const token = String(req.get('X-Analytics-Token') || '');
    await proxyAnalytics('GET', `/summary?days=${days}`, res, undefined, {
      ...(token ? { 'X-Analytics-Token': token } : {})
    });
  });

  app.get('/api/kubernetes-status', async (_req, res) => {
    await proxyKubernetesStatus(res);
  });

  app.get('/api/knowledge', async (req, res) => {
    await proxyKnowledgeGraph(req.query.limit, res);
  });

  app.get('/script.js', async (_req, res) => {
    try {
      await sendLocalizedScript(res, 'script.js');
    } catch (error) {
      console.error(error);
      res.status(500).type('text').send('Could not load script');
    }
  });

  app.get('/assets/knowledge-graph.js', async (_req, res) => {
    try {
      const source = await fs.readFile(path.join(root, 'assets', 'knowledge-graph.js'), 'utf8');
      res.type('application/javascript').send(localizeClientScript(source));
    } catch (error) {
      console.error(error);
      res.status(500).type('text').send('Could not load graph script');
    }
  });

  for (const [routes, fileName, errorMessage] of STATIC_PAGES) {
    app.get(routes, async (_req, res) => {
      try {
        await sendStaticPage(res, fileName);
      } catch (error) {
        console.error(error);
        res.status(500).type('text').send(errorMessage);
      }
    });
  }

  app.use((req, res, next) => {
    if (BLOCKED_PATHS.some((pattern) => pattern.test(req.path))) {
      res.status(404).type('text').send('Not found');
      return;
    }
    next();
  });

  return app;
}

module.exports = {
  SECURITY_HEADERS,
  BLOCKED_PATHS,
  stripExternalFontLinks,
  localizeBrowserDependencies,
  localizeClientScript,
  stripMetaLinks,
  addStatusNavigation,
  addGrepNavigation,
  addKernelGrepAssets,
  addNavigationCueAssets,
  moveMetaNavigationToFooter,
  addPrivacyNavigation,
  hardenHtml,
  normalizedSearchLimit,
  normalizedGraphLimit,
  searchServiceTarget,
  analyticsServiceTarget,
  sendAnalyticsEvent,
  proxyAnalytics,
  proxyKernelGrep,
  sanitizedKubernetesStatus,
  proxyKubernetesStatus,
  proxyKnowledgeGraph,
  securityHeaders,
  registerRoutes
};
