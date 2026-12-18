// Open Graph card (1200×630 PNG) per article in the NODE style: #000 surface,
// #fff ink, 1px lines instead of boxes, IBM Plex Mono only, the cover as a
// 1-bit Atkinson halftone. Pure functions; the PNG is rendered by resvg-wasm
// in lib/og-image-worker.js so decoding the cover never blocks requests.
const fs = require('node:fs');
const path = require('node:path');
const { renderDitherPng, COVER_TONE } = require('./dither-render');

const WIDTH = 1200;
const HEIGHT = 630;
const PAD = 64;
const COVER_WIDTH = 440; // right column; text gets the rest
const COVER_DITHER_WIDTH = COVER_WIDTH / 2; // 2×2 dots, same raster as the article hero
const ADVANCE = 0.6; // IBM Plex Mono: every glyph is 600/1000 em wide

const FONT_DIR = path.join(__dirname, 'og-fonts');
const FONT_FILES = ['ibm-plex-mono-400.ttf', 'ibm-plex-mono-700.ttf'];
// Fallback for glyphs outside Plex's Latin subset (→, CJK, …), present in
// the runtime image for the EPUB covers.
const FALLBACK_FONTS = [
  '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf'
];

function escapeXml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Greedy word wrap on a monospace grid. Words longer than a line are split.
function wrap(text, maxChars) {
  const lines = [];
  let line = '';
  for (let word of String(text || '').replace(/\s+/g, ' ').trim().split(' ')) {
    while (word.length > maxChars) {
      if (line) { lines.push(line); line = ''; }
      lines.push(`${word.slice(0, maxChars - 1)}-`);
      word = word.slice(maxChars - 1);
    }
    if (!line) line = word;
    else if (line.length + 1 + word.length <= maxChars) line += ` ${word}`;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
}

function clamp(lines, max) {
  if (lines.length <= max) return lines;
  const kept = lines.slice(0, max);
  kept[max - 1] = `${kept[max - 1].replace(/[\s.,:;–-]+$/, '')}…`;
  return kept;
}

// Largest title size that fits in four lines; below that it gets cut.
function fitTitle(title, width) {
  for (const size of [60, 54, 48, 42, 38]) {
    const lines = wrap(title, Math.floor(width / (size * ADVANCE)));
    if (lines.length <= 4) return { size, lines };
  }
  const size = 38;
  return { size, lines: clamp(wrap(title, Math.floor(width / (size * ADVANCE))), 4) };
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

function textLines(lines, { x, y, size, lineHeight, weight = 400, letterSpacing = 0 }) {
  return lines.map((line, index) => (
    `<text x="${x}" y="${y + (index * lineHeight)}" font-size="${size}" font-weight="${weight}"${letterSpacing ? ` letter-spacing="${letterSpacing}"` : ''}>${escapeXml(line)}</text>`
  )).join('\n  ');
}

// card: { title, excerpt, category, date, readingTime, path, site }
// coverPng: Buffer of the dithered cover (grayscale PNG) or null.
function buildOgSvg(card, coverPng = null) {
  const hasCover = Boolean(coverPng);
  const textRight = hasCover ? WIDTH - COVER_WIDTH - PAD : WIDTH - PAD;
  const textWidth = textRight - PAD;
  const charsAt = (size) => Math.floor(textWidth / (size * ADVANCE));

  const kicker = ['KERNEL NOTES', card.category ? `// ${String(card.category).toUpperCase()}` : '']
    .filter(Boolean).join(' ');
  const { size, lines } = fitTitle(card.title, textWidth);
  const titleTop = 224;
  const titleLineHeight = Math.round(size * 1.12);
  const excerptTop = titleTop + ((lines.length - 1) * titleLineHeight) + 60;
  const excerptLines = excerptTop <= 500
    ? clamp(wrap(card.excerpt, charsAt(22)), Math.max(1, Math.min(3, Math.floor((500 - excerptTop) / 31) + 1)))
    : [];
  const meta = [formatDate(card.date), card.readingTime ? `${card.readingTime} MIN` : ''].filter(Boolean).join('  ·  ');
  const urlText = card.site || 'blog.obivan.org';

  const promptPath = `${(card.path || '').replace(/^\//, '') || 'index'}.md`;
  const promptChars = charsAt(18) - 7;
  const prompt = `$ cat ${promptPath.length > promptChars ? `…${promptPath.slice(-(promptChars - 1))}` : promptPath}`;

  const cover = hasCover
    ? [
      `<image x="${WIDTH - COVER_WIDTH}" y="0" width="${COVER_WIDTH}" height="${HEIGHT}" preserveAspectRatio="none" image-rendering="optimizeSpeed" href="data:image/png;base64,${coverPng.toString('base64')}"/>`,
      `<rect x="${WIDTH - COVER_WIDTH}" y="0" width="1" height="${HEIGHT}" fill="#fff"/>`
    ].join('\n  ')
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <rect width="${WIDTH}" height="${HEIGHT}" fill="#000"/>
  ${cover}
  <g fill="#fff" font-family="IBM Plex Mono, DejaVu Sans Mono, monospace">
  ${textLines([kicker], { x: PAD, y: 86, size: 20, lineHeight: 0, weight: 700, letterSpacing: 2 })}
  <rect x="${PAD}" y="110" width="${textWidth}" height="1"/>
  ${textLines([prompt], { x: PAD, y: 148, size: 18, lineHeight: 0 })}
  <rect x="${PAD + Math.round((prompt.length + 1) * 18 * ADVANCE)}" y="133" width="11" height="20"/>
  ${textLines(lines, { x: PAD, y: titleTop, size, lineHeight: titleLineHeight, weight: 700 })}
  ${textLines(excerptLines, { x: PAD, y: excerptTop, size: 22, lineHeight: 31 })}
  <rect x="${PAD}" y="${HEIGHT - 98}" width="${textWidth}" height="1"/>
  ${textLines([urlText], { x: PAD, y: HEIGHT - 58, size: 18, lineHeight: 0 })}
  <text x="${textRight}" y="${HEIGHT - 58}" font-size="18" text-anchor="end">${escapeXml(meta)}</text>
  </g>
</svg>`;
}

function readFonts() {
  const files = [...FONT_FILES.map((file) => path.join(FONT_DIR, file)), ...FALLBACK_FONTS];
  return files.flatMap((file) => {
    try {
      return [new Uint8Array(fs.readFileSync(file))];
    } catch {
      return [];
    }
  });
}

let resvgReady = null;
let fonts = null;
async function loadResvg() {
  const resvg = require('@resvg/resvg-wasm');
  if (!resvgReady) {
    const wasm = path.join(path.dirname(require.resolve('@resvg/resvg-wasm')), 'index_bg.wasm');
    resvgReady = resvg.initWasm(fs.readFileSync(wasm)).catch((error) => {
      if (!/already initialized/i.test(String(error && error.message))) throw error;
    });
  }
  await resvgReady;
  fonts = fonts || readFonts();
  return resvg.Resvg;
}

async function renderOgPng(card, cover = null) {
  let coverPng = null;
  if (cover && cover.buffer) {
    try {
      // Same halftone as the NODE article hero ("B: Raster"), cropped to the column.
      coverPng = renderDitherPng(cover.buffer, cover.ext, COVER_DITHER_WIDTH, { aspect: COVER_WIDTH / HEIGHT, method: 'bayer', tone: COVER_TONE });
    } catch {
      coverPng = null; // a broken cover must not cost the whole card
    }
  }
  const Resvg = await loadResvg();
  const svg = buildOgSvg(card, coverPng);
  const png = new Resvg(svg, {
    fitTo: { mode: 'original' },
    font: {
      fontBuffers: fonts,
      loadSystemFonts: false,
      defaultFontFamily: 'IBM Plex Mono',
      monospaceFamily: 'IBM Plex Mono'
    }
  }).render().asPng();
  return Buffer.from(png);
}

// Everything that changes the picture for the same card: part of the URL.
const RENDERER_FILES = [path.join(__dirname, 'og-image-render.js'), path.join(__dirname, 'dither-render.js'), path.join(__dirname, 'ascii-art-render.js'),
  ...FONT_FILES.map((file) => path.join(FONT_DIR, file))];

module.exports = { WIDTH, HEIGHT, RENDERER_FILES, buildOgSvg, renderOgPng, wrap, fitTitle };
