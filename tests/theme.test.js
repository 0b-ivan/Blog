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

describe('ASCII-art twins for the NODE mode', () => {
  const { asciiTwinFor, addAsciiSources } = require('../lib/ascii-art');
  const { articleCoverStyle } = require('../lib/post-cover');

  // Artikel-Assets und Cover sind Content und fehlen in einem Software-Release.
  // Die Tests nutzen deshalb ein eigenes Asset-Verzeichnis statt echter Artikel.
  const fixtureRoot = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'ascii-twins-'));
  for (const twin of [
    'assets/posts/example-post/01-photo.ascii.svg',
    'assets/covers/example-post.ascii.svg'
  ]) {
    fs.mkdirSync(path.join(fixtureRoot, path.dirname(twin)), { recursive: true });
    fs.writeFileSync(path.join(fixtureRoot, twin), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  }
  afterAll(() => fs.rmSync(fixtureRoot, { recursive: true, force: true }));

  it('maps photos to committed twins and ignores everything else', () => {
    expect(asciiTwinFor('/assets/profile-obivan.PNG')).toBe('/assets/profile-obivan.ascii.svg');
    expect(asciiTwinFor('assets/profile-obivan.PNG')).toBe('/assets/profile-obivan.ascii.svg');
    expect(asciiTwinFor('/assets/posts/example-post/01-photo.jpg', fixtureRoot)).toBe('/assets/posts/example-post/01-photo.ascii.svg');
    expect(asciiTwinFor('/assets/posts/example-post/02-missing.jpg', fixtureRoot)).toBe('');
    expect(asciiTwinFor('/assets/posts/dependabot/02-alerts.svg')).toBe('');
    expect(asciiTwinFor('/assets/posts/../../etc/passwd.png')).toBe('');
    expect(asciiTwinFor('https://example.com/a.jpg')).toBe('');
  });

  it('adds data-ascii-src without touching the original src', () => {
    const html = addAsciiSources('<img src="/assets/profile-obivan.PNG" alt="Ivan">');
    expect(html).toBe('<img data-ascii-src="/assets/profile-obivan.ascii.svg" src="/assets/profile-obivan.PNG" alt="Ivan">');
    expect(addAsciiSources(html)).toBe(html);
  });

  it('exposes the cover twin as a CSS variable', () => {
    const style = articleCoverStyle({ coverImage: '/assets/covers/example-post.png' }, { assetRoot: fixtureRoot });
    expect(style).toContain('--article-cover-ascii: url(/assets/covers/example-post.ascii.svg)');
    const plain = articleCoverStyle({ coverImage: '/assets/covers/no-twin.png' }, { assetRoot: fixtureRoot });
    expect(plain).not.toContain('--article-cover-ascii');
  });

  it('ships monochrome twins only', () => {
    const svg = fs.readFileSync(path.join(root, 'assets/profile-obivan.ascii.svg'), 'utf8');
    const colours = svg.match(/#[0-9a-f]{3,8}\b/gi) || [];
    expect(colours.every((c) => /^#(?:000|fff)$/i.test(c))).toBe(true);
  });
});
