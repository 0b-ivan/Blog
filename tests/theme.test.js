const fs = require('node:fs');
const path = require('node:path');
const request = require('supertest');
const { createApp } = require('../app');
const { injectTheme } = require('../lib/theme');

const root = path.join(__dirname, '..');

describe('NODE dark mode', () => {
  it('puts the bootstrap script first in <head> and the theme stylesheet last', async () => {
    const res = await request(createApp()).get('/posts/2026-08-19-dependabot-im-einsatz');
    expect(res.status).toBe(200);

    const head = res.text.slice(0, res.text.indexOf('</head>'));
    const firstTag = head.slice(head.indexOf('<head>') + 6).trim();
    expect(firstTag.startsWith('<script src="/assets/theme.js')).toBe(true);

    const stylesheets = [...head.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]);
    expect(stylesheets.at(-1)).toMatch(/^\/assets\/css\/theme-node\.css/);
  });

  it('is wired into static pages as well', async () => {
    for (const url of ['/', '/about', '/glossary', '/snippets/']) {
      const res = await request(createApp()).get(url);
      expect(res.text, url).toContain('/assets/theme.js');
      expect(res.text, url).toContain('/assets/css/theme-node.css');
    }
  });

  it('is idempotent and leaves fragments alone', () => {
    const page = '<!doctype html><html><head><title>x</title></head><body></body></html>';
    const once = injectTheme(page);
    expect(injectTheme(once)).toBe(once);
    expect(injectTheme('<p>fragment</p>')).toBe('<p>fragment</p>');
  });

  it('stays monochrome: no colour literals besides black and white in the theme layer', () => {
    const css = fs.readFileSync(path.join(root, 'assets/css/theme-node.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split('html[data-theme="node"] {')[1];
    const colours = css.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi) || [];
    expect(colours.filter((c) => !/^#(?:000|fff)$/i.test(c))).toEqual([]);
  });

  it('reads and stores the choice per device and follows the OS without one', () => {
    const script = fs.readFileSync(path.join(root, 'assets/theme.js'), 'utf8');
    expect(script).toContain("globalThis.localStorage.getItem(KEY)");
    expect(script).toContain('prefers-color-scheme: dark');
  });
});

describe('page-wide a11y basics', () => {
  const { addSkipLink } = require('../lib/a11y');

  it('adds a skip link to the first <main> and keeps an existing id', () => {
    const page = '<!doctype html><html><head></head><body><main class="x">hi</main></body></html>';
    const out = addSkipLink(page);
    expect(out).toContain('<a class="skip-link" href="#main">');
    expect(out).toContain('<main id="main" class="x">');
    expect(addSkipLink(out)).toBe(out);

    const withId = addSkipLink('<html><body><main id="content"></main></body></html>');
    expect(withId).toContain('href="#content"');
  });

  it('is served on real pages', async () => {
    const res = await request(createApp()).get('/about');
    expect(res.text).toMatch(/<body[^>]*>\s*<a class="skip-link" href="#main">/);
  });
});
