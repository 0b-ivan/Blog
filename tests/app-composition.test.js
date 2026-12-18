const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const request = require('supertest');
const { createApp } = require('../app');
const staging = require('../staging-server');
const { readPosts } = require('../server');

const root = path.join(__dirname, '..');

describe('composed blog app', () => {
  it('renders an article once through hardening and the SEO head', async () => {
    const res = await request(createApp()).get('/posts/2026-08-19-dependabot-im-einsatz');

    expect(res.status).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.text).toContain('rel="canonical"');
    expect(res.text.match(/rel="canonical"/g)).toHaveLength(1);
    expect(res.text).not.toContain('cdn.jsdelivr.net');
    expect(res.text).toContain('/vendor/mermaid/');
  });

  it('versions vendor URLs so an upgrade is not hidden by the year-long cache', async () => {
    const app = createApp();
    const res = await request(app).get('/posts/2026-08-19-dependabot-im-einsatz');
    const { version } = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/mermaid/package.json'), 'utf8'));
    const src = `/vendor/mermaid/mermaid.esm.min.mjs?v=${version}`;
    expect(res.text).toContain(src);
    const asset = await request(app).get(src);
    expect(asset.status).toBe(200);
    expect(asset.headers['cache-control']).toMatch(/immutable/);
  });

  it('returns 404 for unknown articles', async () => {
    const res = await request(createApp()).get('/posts/does-not-exist');
    expect(res.status).toBe(404);
  });

  it('only marks staging responses', async () => {
    const prod = await request(createApp()).get('/about');
    const stage = await request(staging.createApp()).get('/about');

    expect(prod.text).not.toContain('staging-banner');
    expect(stage.text).toContain('staging-banner');
    expect(stage.text).toContain('rel="canonical"');
  });

  it('keeps robots.txt and legacy redirects', async () => {
    const app = createApp();
    expect((await request(app).get('/robots.txt')).status).toBe(200);
    const redirect = await request(app).get('/about.html');
    expect(redirect.status).toBe(301);
    expect(redirect.headers.location).toBe('/about');
  });

  it('never monkeypatches res.send', () => {
    for (const file of ['app.js', 'server.js', 'enhanced-server.js', 'privacy-server.js', 'seo-server.js', 'staging-server.js']) {
      const source = fs.readFileSync(path.join(root, file), 'utf8');
      expect(source, file).not.toMatch(/res\.send\s*=/);
    }
  });
});

describe('readPosts revalidation', () => {
  it('keeps the parsed posts when files did not change after the interval', async () => {
    const previousTtl = process.env.POSTS_CACHE_TTL_MS;
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'kernel-notes-revalidate-'));
    process.env.POSTS_CACHE_TTL_MS = '1';

    try {
      await fsp.writeFile(path.join(tmpDir, 'a.md'), '---\ntitle: A\ndate: 2026-08-21\n---\nBody', 'utf8');
      const first = await readPosts(tmpDir);
      await new Promise((resolve) => globalThis.setTimeout(resolve, 5));
      const second = await readPosts(tmpDir);

      expect(second).toBe(first);
    } finally {
      if (previousTtl === undefined) delete process.env.POSTS_CACHE_TTL_MS;
      else process.env.POSTS_CACHE_TTL_MS = previousTtl;
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
