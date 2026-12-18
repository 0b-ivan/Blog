// Links raster images to their ASCII-art twins (scripts/render-ascii-art.js)
// so the NODE dark mode can show them. Light mode is untouched: the markup
// keeps the original src, only a data-ascii-src attribute is added, and
// assets/theme.js swaps the source while the dark mode is active.
const fs = require('node:fs');
const path = require('node:path');

const defaultRoot = path.join(__dirname, '..');
const twinCache = new Map();

// root ist injizierbar, damit Tests nicht von Content-Dateien abhängen, die in
// einem Software-Release (ohne assets/posts und assets/covers) fehlen.
function asciiTwinFor(src, root = defaultRoot) {
  const clean = String(src || '').split(/[?#]/)[0];
  if (!/^\/?assets\/(?:posts\/[\w./-]+|covers\/[\w./-]+|profile-obivan)\.(?:jpe?g|png)$/i.test(clean)) return '';
  if (clean.includes('..')) return '';
  const relative = clean.replace(/^\//, '').replace(/\.[^.]+$/, '.ascii.svg');
  const key = `${root}\0${relative}`;
  if (!twinCache.has(key)) {
    twinCache.set(key, fs.existsSync(path.join(root, relative)));
  }
  return twinCache.get(key) ? `/${relative}` : '';
}

function addAsciiSources(html) {
  return String(html || '').replace(/<img\b[^>]*>/gi, (tag) => {
    if (/\bdata-ascii-src=/i.test(tag)) return tag;
    const src = (/\bsrc="([^"]+)"/i.exec(tag) || [])[1];
    const twin = asciiTwinFor(src);
    return twin ? tag.replace(/^<img\b/i, `<img data-ascii-src="${twin}"`) : tag;
  });
}

function asciiArtTransform(html) {
  return addAsciiSources(html);
}

module.exports = { asciiTwinFor, addAsciiSources, asciiArtTransform };
