// Open Graph cards per article, rendered on demand (see og-image-render.js).
//
// Articles and covers are content, published separately from software
// releases, so the cards are not committed next to them. The app renders
// /og/<posts|archive>/<slug>.png from whatever post and cover are present,
// in a worker, keeps a small LRU in memory and lets the CDN cache the rest.
// The URL carries the renderer hash plus a hash of the card's input: a new
// renderer, a retitled post or a replaced cover all get a new URL.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { RENDERER_FILES, WIDTH, HEIGHT } = require('./og-image-render');

const defaultRoot = path.join(__dirname, '..');
const SECTIONS = { posts: 'active', archive: 'archived' };
const CACHE_LIMIT = 64;
const MAX_QUEUE = 16;

const RENDER_HASH = (() => {
  const hash = crypto.createHash('sha256');
  for (const file of RENDERER_FILES) hash.update(fs.readFileSync(file));
  return hash.digest('hex').slice(0, 10);
})();

function siteHost(siteUrl) {
  try {
    return new (require('node:url').URL)(siteUrl).host;
  } catch {
    return 'blog.obivan.org';
  }
}

function coverPath(post) {
  const cover = String((post && post.coverImage) || '').trim();
  return /^\/assets\/covers\/[\w.-]+\.(?:jpe?g|png)$/i.test(cover) ? cover : '';
}

// Everything the picture is drawn from. `section` is posts|archive.
function cardFor(post, section, siteUrl) {
  return {
    title: String(post.title || post.slug),
    excerpt: String(post.excerpt || ''),
    category: String(post.category || ''),
    date: String(post.publishedAt || post.date || ''),
    readingTime: Number(post.readingTime) || 0,
    path: `/${section}/${post.slug}`,
    site: siteHost(siteUrl)
  };
}

function coverStamp(cover, root) {
  if (!cover) return '';
  try {
    const stat = fs.statSync(path.join(root, cover));
    return `${cover}:${stat.size}`;
  } catch {
    return '';
  }
}

function cardHash(card, cover, root) {
  return crypto.createHash('sha256')
    .update(JSON.stringify(card))
    .update(coverStamp(cover, root))
    .digest('hex')
    .slice(0, 10);
}

function ogImageUrl(post, section, { siteUrl = '', root = defaultRoot } = {}) {
  if (!post || !post.slug || !SECTIONS[section]) return '';
  const card = cardFor(post, section, siteUrl);
  return `${siteUrl}/og/${section}/${encodeURIComponent(post.slug)}.png?v=${RENDER_HASH}-${cardHash(card, coverPath(post), root)}`;
}

// --- rendering: one worker, a small queue, an in-memory LRU ---------------

const cache = new Map();
let worker = null;
let nextId = 0;
const pending = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(path.join(__dirname, 'og-image-worker.js'));
  worker.unref();
  worker.on('message', ({ id, body, error }) => {
    const job = pending.get(id);
    if (!job) return;
    pending.delete(id);
    if (error) job.reject(new Error(error));
    else job.resolve(Buffer.from(body));
  });
  worker.on('error', (error) => {
    for (const job of pending.values()) job.reject(error);
    pending.clear();
    worker = null;
  });
  return worker;
}

function renderInWorker(card, coverFile) {
  if (pending.size >= MAX_QUEUE) {
    return Promise.reject(Object.assign(new Error('OG renderer busy'), { busy: true }));
  }
  return new Promise((resolve, reject) => {
    const id = nextId += 1;
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, card, coverFile });
  });
}

function renderCard(card, cover, root) {
  const key = `${JSON.stringify(card)}|${coverStamp(cover, root)}`;
  if (cache.has(key)) {
    const hit = cache.get(key);
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const rendering = renderInWorker(card, cover ? path.join(root, cover) : null);
  cache.set(key, rendering); // concurrent requests share one render
  rendering.catch(() => cache.delete(key));
  while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
  return rendering;
}

// loadPosts(section) -> posts of that section; injected so tests need no
// content files.
function registerRoutes(app, { loadPosts, resolvePost, siteUrl = '', root = defaultRoot }) {
  app.get('/og/:section/:file', async (req, res) => {
    const { section, file } = req.params;
    const match = /^([\w.-]+)\.png$/.exec(file);
    if (!SECTIONS[section] || !match) {
      res.status(404).type('text').send('Not found');
      return;
    }
    try {
      const post = resolvePost(await loadPosts(section), match[1]);
      if (!post || post.slug !== match[1]) {
        res.status(404).type('text').send('Not found');
        return;
      }
      const cover = coverPath(post);
      const png = await renderCard(cardFor(post, section, siteUrl), cover, root);
      res.set('Content-Type', 'image/png');
      // Versioned URL (?v=renderer + input hash): safe to cache for long.
      res.set('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
      res.send(png);
    } catch (error) {
      if (error.busy) {
        res.set('Retry-After', '2');
        res.status(503).type('text').send('Busy');
        return;
      }
      console.error(`OG render failed for ${section}/${match[1]}: ${error.message}`);
      res.status(500).type('text').send('Could not render');
    }
  });
  return app;
}

module.exports = { WIDTH, HEIGHT, RENDER_HASH, cardFor, ogImageUrl, registerRoutes };
