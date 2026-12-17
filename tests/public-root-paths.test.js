const request = require('supertest');
const { createApp, isPublicRootPath } = require('../server');

describe('public root paths', () => {
  it('allows pages, frontend files and snippets', () => {
    for (const allowed of ['/', '/about', '/about.html', '/script.js', '/styles.css', '/build-info.json', '/snippets/', '/snippets/index.html', '/posts/_sources.json']) {
      expect(isPublicRootPath(allowed), allowed).toBe(true);
    }
  });

  it('blocks source code, configuration and markdown sources', () => {
    for (const blocked of ['/seo-server.js', '/staging-server.js', '/lib/glossary.js', '/config/glossary.json', '/posts/a.md', '/VERSION', '/README.md']) {
      expect(isPublicRootPath(blocked), blocked).toBe(false);
    }
  });

  it('does not serve server source files over HTTP', async () => {
    const app = createApp();
    for (const sourcePath of ['/lib/escape-html.js', '/seo-server.js']) {
      const res = await request(app).get(sourcePath);
      expect(res.text).not.toContain('module.exports');
    }
  });
});
