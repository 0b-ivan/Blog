// Monochrome versions of photos for the NODE dark mode, generated on demand
// as 1-bit dithering (black/white dots, PNG). The profile photo also has a
// turntable strip. The ASCII renderer stays available as mode 'ascii'.
//
// Photos live in content volumes (assets/posts, assets/covers) that are
// published separately from software releases, so committed twins next to
// them would never reach production for already published articles. Instead
// the app renders `/ascii/<original path>` from whatever original is present,
// in a worker thread, caches the result in memory and lets the CDN/browser
// cache it. Light mode is untouched: markup keeps the original src and only
// gains data-ascii-src, which assets/theme.js swaps in while NODE mode is on.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { Worker } = require('node:worker_threads');

// root ist injizierbar, damit Tests nicht von Content-Dateien abhängen, die in
// einem Software-Release (ohne assets/posts und assets/covers) fehlen.
const defaultRoot = path.join(__dirname, '..');
const PHOTO_PATTERN = /^\/?assets\/(?:(posts|covers)\/[\w.-]+(?:\/[\w.-]+)*|profile-obivan(?:-turn)?)\.(?:jpe?g|png)$/i;
// Per kind: renderer and its size (dither: pixel width, ascii: columns).
const RENDERERS = {
  posts: { mode: 'dither', size: 480 },
  covers: { mode: 'dither', size: 560 },
  profile: { mode: 'dither', size: 300, options: { portrait: true } }
};
// Photos with a turntable strip: N square views stacked vertically, frame 0 =
// front. theme.js/theme-node.css step through them; light mode never sees it.
const TURNS = { 'assets/profile-obivan.png': { src: 'assets/profile-obivan-turn.jpg', frames: 9 } };
// Renders are cached for a day by browsers and the CDN under their URL. The
// URL therefore carries the renderer's own hash and the original's size: a
// new renderer or a replaced photo gets a new URL instead of a stale image.
const RENDER_HASH = (() => {
  const hash = require('node:crypto').createHash('sha256');
  for (const file of ['ascii-art-render.js', 'dither-render.js']) hash.update(fs.readFileSync(path.join(__dirname, file)));
  hash.update(JSON.stringify(RENDERERS));
  return hash.digest('hex').slice(0, 10);
})();
const CACHE_LIMIT = 120;
const MAX_QUEUE = 24;

function normalizePhotoPath(src) {
  const clean = String(src || '').split(/[?#]/)[0];
  const match = PHOTO_PATTERN.exec(clean);
  if (!match || clean.includes('..')) return null;
  return { relative: clean.replace(/^\//, ''), kind: match[1] ? match[1].toLowerCase() : 'profile' };
}

function asciiUrlFor(src, root = defaultRoot) {
  const photo = normalizePhotoPath(src);
  if (!photo) return '';
  // Only link originals that exist; a missing file would become a broken image.
  let size;
  try {
    size = fs.statSync(path.join(root, photo.relative)).size;
  } catch {
    return '';
  }
  return `/ascii/${photo.relative}?v=${RENDER_HASH}-${size.toString(36)}`;
}

function addAsciiSources(html, root = defaultRoot) {
  return String(html || '').replace(/<img\b[^>]*>/gi, (tag) => {
    if (/\bdata-ascii-src=/i.test(tag)) return tag;
    const src = (/\bsrc="([^"]+)"/i.exec(tag) || [])[1];
    const photo = normalizePhotoPath(src);
    const turn = photo && TURNS[photo.relative.toLowerCase()];
    const turnUrl = turn && asciiUrlFor(turn.src, root);
    if (turnUrl) {
      return tag.replace(/^<img\b/i, `<img data-ascii-src="${turnUrl}" data-ascii-frames="${turn.frames}"`);
    }
    const url = asciiUrlFor(src, root);
    return url ? tag.replace(/^<img\b/i, `<img data-ascii-src="${url}"`) : tag;
  });
}

function asciiArtTransform(html) {
  return addAsciiSources(html);
}

// --- rendering: one worker, a small queue, an in-memory LRU ---------------

const cache = new Map();
let worker = null;
let nextId = 0;
const pending = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(path.join(__dirname, 'ascii-art-worker.js'));
  worker.unref();
  worker.on('message', ({ id, body, type, error }) => {
    const job = pending.get(id);
    if (!job) return;
    pending.delete(id);
    if (error) job.reject(new Error(error));
    else job.resolve({ body: typeof body === 'string' ? body : Buffer.from(body), type });
  });
  worker.on('error', (error) => {
    for (const job of pending.values()) job.reject(error);
    pending.clear();
    worker = null;
  });
  return worker;
}

function renderInWorker(file, renderer) {
  if (pending.size >= MAX_QUEUE) {
    return Promise.reject(Object.assign(new Error('ASCII renderer busy'), { busy: true }));
  }
  return new Promise((resolve, reject) => {
    const id = nextId += 1;
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, file, ...renderer });
  });
}

async function renderPhoto(photo, root = defaultRoot) {
  const file = path.join(root, photo.relative);
  const stat = await fsp.stat(file);
  const key = `${file}:${stat.mtimeMs}:${stat.size}`;
  if (cache.has(key)) {
    const hit = cache.get(key);
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const rendering = renderInWorker(file, RENDERERS[photo.kind]);
  cache.set(key, rendering); // concurrent requests share one render
  rendering.catch(() => cache.delete(key));
  while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
  return rendering;
}

function registerRoutes(app, { root = defaultRoot } = {}) {
  app.get('/ascii/{*photo}', async (req, res) => {
    const requested = Array.isArray(req.params.photo) ? req.params.photo.join('/') : String(req.params.photo || '');
    const photo = normalizePhotoPath(requested);
    if (!photo) {
      res.status(404).type('text').send('Not found');
      return;
    }
    try {
      const { body, type } = await renderPhoto(photo, root);
      res.set('Content-Type', type);
      // The URL is versioned (?v=renderer hash + size), so it may live long.
      res.set('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
      res.send(body);
    } catch (error) {
      if (error.code === 'ENOENT') {
        res.status(404).type('text').send('Not found');
        return;
      }
      if (error.busy) {
        res.set('Retry-After', '2');
        res.status(503).type('text').send('Busy');
        return;
      }
      console.error(`Photo render failed for ${photo.relative}: ${error.message}`);
      res.status(500).type('text').send('Could not render');
    }
  });
  return app;
}

module.exports = { asciiUrlFor, addAsciiSources, asciiArtTransform, normalizePhotoPath, registerRoutes };
