const fs = require('node:fs/promises');
const path = require('node:path');
const request = require('supertest');
const { createApp } = require('../app');

describe('global knowledge network wiring', () => {
  it('serves the knowledge route through the hardened HTML pipeline', async () => {
    const res = await request(createApp()).get('/knowledge');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/html/);
    expect(res.headers['x-robots-tag']).toBe('noindex,follow');
    expect(res.text.match(/href="\/status">Status<\/a>/g)).toHaveLength(1);
  });

  it('proxies the knowledge graph from the search service', async () => {
    const source = await fs.readFile(path.join(__dirname, '..', 'privacy-server.js'), 'utf8');

    expect(source).toContain("app.get('/api/knowledge'");
    expect(source).toContain("searchServiceTarget('/graph/all')");
  });

  it('loads shared navigation from the fallback shell', async () => {
    const source = await fs.readFile(path.join(__dirname, '..', 'index.html'), 'utf8');

    expect(source).toContain('<script src="/assets/tag-navigation.js"></script>');
    expect(source).toContain('Kernel Notes');
  });

  it('uses the sanitized knowledge API and local ForceGraph asset', async () => {
    const source = await fs.readFile(
      path.join(__dirname, '..', 'assets', 'knowledge-network.js'),
      'utf8'
    );

    expect(source).toContain("fetch('/api/knowledge?limit=5'");
    expect(source).toContain("const FORCE_GRAPH_SRC = '/vendor/force-graph/force-graph.min.js'");
    expect(source).toContain('knowledge://kernel-notes/global');
  });
});
