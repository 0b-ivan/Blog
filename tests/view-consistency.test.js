const request = require('supertest');
const { hardenHtml } = require('../privacy-server');
const { createApp } = require('../app');

const CANONICAL_FOOTER = ['/archive', '/rss.xml', '/about', '/datenschutz', '/impressum'];

function footerLinks(html) {
  const footer = html.match(/<footer\b[^>]*site-footer[^>]*>[\s\S]*?<\/footer>/i);
  return footer ? [...footer[0].matchAll(/href="([^"]+)"/g)].map((match) => match[1]) : [];
}

describe('consistent views', () => {
  it('replaces template-specific footer links with the canonical footer', () => {
    const html = '<html><body><footer class="site-footer"><p>© 2026 Kernel Notes</p><div class="footer-links"><a href="index.html">Startseite</a></div></footer></body></html>';
    expect(footerLinks(hardenHtml(html))).toEqual(CANONICAL_FOOTER);
  });

  it('adds the canonical footer to pages without one', () => {
    expect(footerLinks(hardenHtml('<html><body><main></main></body></html>'))).toEqual(CANONICAL_FOOTER);
  });

  it('serves a tag overview at /tags', async () => {
    const res = await request(createApp()).get('/tags');
    expect(res.status).toBe(200);
    expect(res.text).toContain('<h1>Alle Tags</h1>');
    expect(footerLinks(res.text)).toEqual(CANONICAL_FOOTER);
  });
});

describe('article pager', () => {
  const { findAdjacentPosts } = require('../server');
  it('links the older and newer neighbour in publication order', () => {
    const posts = [{ slug: 'c' }, { slug: 'b' }, { slug: 'a' }];
    expect(findAdjacentPosts(posts, { slug: 'b' })).toEqual({ newer: { slug: 'c' }, older: { slug: 'a' } });
    expect(findAdjacentPosts(posts, { slug: 'c' })).toEqual({ newer: null, older: { slug: 'b' } });
  });
});

describe('knowledge nav group', () => {
  it('groups Snippets, Glossar and Wissensnetz under "Wissen" without losing a link', () => {
    const html = '<html><body><header class="site-header"><nav class="main-nav"><a href="/#posts">Artikel</a><a href="/#topics">Themen</a><a href="/snippets/" aria-current="page">Snippets</a><a href="/glossary">Glossar</a><a href="/knowledge">Wissensnetz</a><a href="/archive">Archiv</a></nav></header><main></main></body></html>';
    const nav = hardenHtml(html).match(/<nav class="main-nav"[\s\S]*?<\/nav>/)[0];
    expect(nav).toContain('data-nav-group');
    expect([...nav.matchAll(/href="([^"]+)"/g)].map((m) => m[1])).toEqual(['/#posts', '/#topics', '/snippets/', '/glossary', '/knowledge', '/archive', '/status']);
    expect(nav).toMatch(/nav-group__menu[^>]*><a href="\/snippets\/" aria-current="page">/);
  });
});
