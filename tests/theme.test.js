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

describe('ASCII-art photos for the NODE mode', () => {
  const express = require('express');
  const { asciiUrlFor, addAsciiSources, normalizePhotoPath, registerRoutes } = require('../lib/ascii-art');
  const { articleCoverStyle } = require('../lib/post-cover');
  const { renderAsciiSvg } = require('../lib/ascii-art-render');
  const { renderDitherPng } = require('../lib/dither-render');

  // Artikel-Assets und Cover sind Content und fehlen in einem Software-Release.
  // Die Tests nutzen deshalb ein eigenes Asset-Verzeichnis statt echter Artikel;
  // das Profilfoto ist Software und liegt immer im Repo.
  const profilePhoto = fs.readFileSync(path.join(root, 'assets/profile-obivan.PNG'));
  const fixtureRoot = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'ascii-art-'));
  for (const photo of ['assets/posts/example-post/01-photo.png', 'assets/covers/example-post.png']) {
    fs.mkdirSync(path.join(fixtureRoot, path.dirname(photo)), { recursive: true });
    fs.writeFileSync(path.join(fixtureRoot, photo), profilePhoto);
  }
  afterAll(() => fs.rmSync(fixtureRoot, { recursive: true, force: true }));

  it('maps existing photos to the on-demand renderer and ignores everything else', () => {
    expect(asciiUrlFor('/assets/profile-obivan.PNG')).toMatch(/^\/ascii\/assets\/profile-obivan\.PNG\?v=[0-9a-f]{10}-[0-9a-z]+$/);
    expect(asciiUrlFor('assets/profile-obivan.PNG')).toBe(asciiUrlFor('/assets/profile-obivan.PNG'));
    expect(asciiUrlFor('/assets/posts/example-post/01-photo.png', fixtureRoot)).toMatch(/^\/ascii\/assets\/posts\/example-post\/01-photo\.png\?v=/);
    expect(asciiUrlFor('/assets/posts/example-post/02-missing.jpg', fixtureRoot)).toBe('');
    expect(asciiUrlFor('/assets/posts/dependabot/02-alerts.svg')).toBe('');
    expect(normalizePhotoPath('/assets/posts/../../etc/passwd.png')).toBeNull();
    expect(asciiUrlFor('https://example.com/a.jpg')).toBe('');
  });

  it('adds data-ascii-src without touching the original src', () => {
    const html = addAsciiSources('<img src="/assets/posts/example-post/01-photo.png" alt="Foto">', fixtureRoot);
    expect(html).toMatch(/^<img data-ascii-src="\/ascii\/assets\/posts\/example-post\/01-photo\.png\?v=[^"]+" src="\/assets\/posts\/example-post\/01-photo\.png" alt="Foto">$/);
    expect(addAsciiSources(html, fixtureRoot)).toBe(html);
  });

  it('swaps the profile photo for its turntable strip in NODE mode only', () => {
    const html = addAsciiSources('<img src="/assets/profile-obivan.PNG" alt="Ivan">');
    expect(html).toMatch(/^<img data-ascii-src="\/ascii\/assets\/profile-obivan-turn\.jpg\?v=[^"]+" data-ascii-frames="9" src="\/assets\/profile-obivan\.PNG" alt="Ivan">$/);
    const css = fs.readFileSync(path.join(root, 'assets/css/theme-node.css'), 'utf8');
    expect(css).toMatch(/img\[data-ascii-frames\]\.is-turning\s*\{\s*animation: kn-turn [\d.]+s steps\(9, jump-none\) 1 both/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*html\[data-theme="node"\] img\[data-ascii-frames\]\.is-turning\s*\{\s*animation: none/);
  });

  it('dithers photos to pure black and white', () => {
    const { PNG } = require('pngjs');
    const png = PNG.sync.read(renderDitherPng(profilePhoto, 'png', 120, { portrait: true }));
    expect(png.width).toBe(120);
    const values = new Set();
    for (let i = 0; i < png.data.length; i += 4) values.add(png.data[i]);
    expect([...values].sort((a, b) => a - b)).toEqual([0, 255]);
    // Backdrop is cut out: the top-left corner (wall) stays black.
    expect(png.data[0]).toBe(0);
  });

  it('renders the turntable strip as whole, equally tall frames', () => {
    const { PNG } = require('pngjs');
    const strip = fs.readFileSync(path.join(root, 'assets/profile-obivan-turn.jpg'));
    const png = PNG.sync.read(renderDitherPng(strip, 'jpg', 300, { portrait: true }));
    expect(png.height).toBe(png.width * 9);
  });

  it('exposes the cover render as a CSS variable', () => {
    const style = articleCoverStyle({ coverImage: '/assets/covers/example-post.png' }, { assetRoot: fixtureRoot });
    expect(style).toMatch(/--article-cover-ascii: url\(\/ascii\/assets\/covers\/example-post\.png\?v=[^)]+\)/);
    const plain = articleCoverStyle({ coverImage: '/assets/covers/no-photo.png' }, { assetRoot: fixtureRoot });
    expect(plain).not.toContain('--article-cover-ascii');
  });

  it('renders a monochrome SVG from a real photo in pure JS', () => {
    const svg = renderAsciiSvg(profilePhoto, 'png', 60);
    expect(svg.startsWith('<svg')).toBe(true);
    expect((svg.match(/#[0-9a-f]{3,8}\b/gi) || []).every((c) => /^#(?:000|fff)$/i.test(c))).toBe(true);
    expect(svg.match(/<text /g).length).toBeGreaterThan(20);
  });

  it('serves renders from content directories and rejects other paths', async () => {
    const app = registerRoutes(express(), { root: fixtureRoot });
    const ok = await request(app).get('/ascii/assets/posts/example-post/01-photo.png');
    expect(ok.status).toBe(200);
    expect(ok.headers['content-type']).toMatch(/image\/png/);
    expect(ok.headers['cache-control']).toMatch(/max-age=/);
    expect((await request(app).get('/ascii/assets/posts/example-post/missing.jpg')).status).toBe(404);
    expect((await request(app).get('/ascii/server.js')).status).toBe(404);
    expect((await request(app).get('/ascii/assets/../package.json')).status).toBe(404);
  }, 30000);

  it('wires the renderer into the app', async () => {
    const res = await request(createApp()).get('/ascii/assets/profile-obivan.PNG');
    expect(res.status).toBe(200);
  }, 30000);
});
