const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const request = require('supertest');
const { PNG } = require('pngjs');

const { buildOgSvg, fitTitle, wrap } = require('../lib/og-image-render');
const { ogImageUrl, registerRoutes } = require('../lib/og-image');
const seo = require('../seo-server');

// Fixture root and posts: a software release ships without posts or covers,
// so these tests must not depend on content files.
const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'og-image-'));
const coverRel = '/assets/covers/example.png';
beforeAll(() => {
  const cover = new PNG({ width: 64, height: 36 });
  for (let i = 0; i < cover.data.length; i += 4) {
    const v = (i / 4) % 64 * 4;
    cover.data.set([v, v, v, 255], i);
  }
  fs.mkdirSync(path.join(fixtureRoot, 'assets/covers'), { recursive: true });
  fs.writeFileSync(path.join(fixtureRoot, coverRel), PNG.sync.write(cover));
});
afterAll(() => fs.rmSync(fixtureRoot, { recursive: true, force: true }));

const post = {
  slug: '2026-01-01-example',
  title: 'Ein Beispielartikel über Kubernetes, Proxmox und Hochverfügbarkeit im Homelab',
  excerpt: 'Kurzer Teaser.',
  category: 'DevOps',
  publishedAt: '2026-01-01',
  readingTime: 4,
  coverImage: coverRel
};

function fixtureApp(posts = { posts: [post], archive: [] }) {
  const app = express();
  registerRoutes(app, {
    root: fixtureRoot,
    loadPosts: async (section) => posts[section],
    resolvePost: (list, slug) => list.find((item) => item.slug === slug) || null
  });
  return app;
}

describe('Open Graph cards', () => {
  it('versions the URL by renderer and card input', () => {
    const url = ogImageUrl(post, 'posts', { root: fixtureRoot, siteUrl: 'https://blog.example' });
    expect(url).toMatch(/^https:\/\/blog\.example\/og\/posts\/2026-01-01-example\.png\?v=[0-9a-f]{10}-[0-9a-f]{10}$/);
    expect(ogImageUrl({ ...post, title: 'Neu' }, 'posts', { root: fixtureRoot })).not.toBe(url.replace('https://blog.example', ''));
    expect(ogImageUrl(post, 'drafts', { root: fixtureRoot })).toBe('');
  });

  it('wraps titles on the monospace grid and shrinks long ones', () => {
    expect(wrap('aaa bbb ccc', 7)).toEqual(['aaa bbb', 'ccc']);
    expect(fitTitle('Kurz', 600).size).toBe(60);
    const long = fitTitle('wort '.repeat(80), 600);
    expect(long.lines).toHaveLength(4);
    expect(long.lines[3].endsWith('…')).toBe(true);
  });

  it('draws strictly monochrome: only #000 and #fff in the SVG', () => {
    const svg = buildOgSvg({ title: 'T <&>', excerpt: 'E', category: 'IT', path: '/posts/x' });
    const colors = new Set(svg.match(/#[0-9a-f]{3,6}\b/gi).map((c) => c.toLowerCase()));
    expect([...colors].every((c) => ['#000', '#fff'].includes(c))).toBe(true);
    expect(svg).toContain('T &lt;&amp;&gt;');
  });

  it('renders a 1200×630 black-and-white PNG with the halftone cover', async () => {
    const res = await request(fixtureApp()).get('/og/posts/2026-01-01-example.png');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['cache-control']).toContain('max-age=86400');
    const png = PNG.sync.read(res.body);
    expect([png.width, png.height]).toEqual([1200, 630]);
    // Cover column holds both black and white dots; the edges are anti-aliased
    // text only on the left, so check the cover column for pure 0/255.
    const values = new Set();
    for (let y = 0; y < 630; y += 7) {
      for (let x = 800; x < 1200; x += 5) values.add(png.data[((y * 1200) + x) * 4]);
    }
    expect([...values].sort((a, b) => a - b)).toEqual([0, 255]);
  }, 20000);

  it('404s unknown sections, slugs and suffix matches', async () => {
    const app = fixtureApp();
    expect((await request(app).get('/og/drafts/2026-01-01-example.png')).status).toBe(404);
    expect((await request(app).get('/og/posts/nope.png')).status).toBe(404);
    expect((await request(app).get('/og/posts/2026-01-01-example.jpg')).status).toBe(404);
  });
});

describe('SEO head', () => {
  it('sets og:image and a large Twitter card when an image is known', () => {
    const html = seo.injectSeoHead('<html><head><title>X</title></head><body></body></html>', {
      canonicalPath: '/posts/x', title: 'X', image: 'https://blog.example/og/posts/x.png?v=1', imageAlt: 'X'
    });
    expect(html).toContain('<meta property="og:image" content="https://blog.example/og/posts/x.png?v=1" />');
    expect(html).toContain('<meta property="og:image:width" content="1200" />');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(html).toContain('<meta name="twitter:image" content="https://blog.example/og/posts/x.png?v=1" />');
    // Idempotent: a second pass replaces instead of duplicating.
    expect(seo.injectSeoHead(html, { canonicalPath: '/posts/x', image: 'https://blog.example/og/posts/x.png?v=1' }).match(/og:image"/g)).toHaveLength(1);
  });

  it('keeps the small card without an image', () => {
    const html = seo.injectSeoHead('<html><head></head></html>', { canonicalPath: '/about' });
    expect(html).toContain('<meta name="twitter:card" content="summary" />');
    expect(html).not.toContain('og:image');
  });
});
