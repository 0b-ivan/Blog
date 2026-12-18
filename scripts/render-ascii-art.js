#!/usr/bin/env node
// Renders monochrome ASCII-art twins of raster images for the NODE dark mode.
//
// For every photo (profile, article photos, covers) this writes
// `<name>.ascii.svg` next to the original: white monospace characters on
// black, brightness mapped to glyph density. The SVGs are static, small
// (a few KB gzipped) and committed, so production needs no image library
// and the browser does no work at runtime. Light mode keeps the originals.
//
// Usage:
//   npm i --no-save sharp          # only needed to render, not at runtime
//   node scripts/render-ascii-art.js            # render missing/outdated
//   node scripts/render-ascii-art.js --force    # re-render everything
//   node scripts/render-ascii-art.js --check    # list images without a twin
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
// Short ramp reads as tone at small sizes; long ramps turn into noise.
const RAMP = ' .:-=+*#%@';
const CHAR_ASPECT = 0.55; // monospace glyph width / line height
const CELL_W = 6;
// >1 darkens mid-tones so faces and objects separate from bright backgrounds.
const GAMMA = 1.4;
const CELL_H = CELL_W / CHAR_ASPECT;

const SOURCES = [
  { dir: 'assets', match: /^profile-obivan\.png$/i, cols: 150 },
  { dir: 'assets/posts', match: /\.(jpe?g|png)$/i, cols: 180, recursive: true },
  { dir: 'assets/covers', match: /\.(jpe?g|png)$/i, cols: 220 }
];

function listImages() {
  const files = [];
  for (const source of SOURCES) {
    const base = path.join(root, source.dir);
    if (!fs.existsSync(base)) continue;
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory() && source.recursive) walk(full);
        else if (entry.isFile() && source.match.test(entry.name)) files.push({ file: full, cols: source.cols });
      }
    };
    walk(base);
  }
  return files;
}

function asciiPath(file) {
  return file.replace(/\.[^.]+$/, '.ascii.svg');
}

function escapeXml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Stretch to the 2nd..98th percentile so dark photos still use the full ramp.
function stretch(values) {
  const sorted = Float32Array.from(values).sort();
  const lo = sorted[Math.floor(sorted.length * 0.02)];
  const hi = sorted[Math.floor(sorted.length * 0.98)];
  const span = Math.max(1, hi - lo);
  return values.map((v) => Math.min(1, Math.max(0, (v - lo) / span)));
}

async function render(sharp, { file, cols }) {
  const meta = await sharp(file).metadata();
  const rows = Math.max(8, Math.round(cols * (meta.height / meta.width) * CHAR_ASPECT));
  const { data } = await sharp(file)
    .flatten({ background: '#000' })
    .grayscale()
    .normalise()
    .sharpen({ sigma: 2, m1: 1, m2: 3 })
    .linear(1.25, -20)
    .resize(cols, rows, { fit: 'fill', kernel: 'lanczos3' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const levels = stretch(Array.from(data, (v) => v / 255)).map((v) => v ** GAMMA);
  const lines = [];
  for (let y = 0; y < rows; y += 1) {
    let line = '';
    for (let x = 0; x < cols; x += 1) {
      line += RAMP[Math.round(levels[(y * cols) + x] * (RAMP.length - 1))];
    }
    lines.push(line);
  }

  const width = cols * CELL_W;
  const height = Math.round(rows * CELL_H);
  const fontSize = (CELL_H * 0.9).toFixed(2);
  const text = lines.map((line, index) => (
    `<text y="${((index + 0.82) * CELL_H).toFixed(1)}" textLength="${width}">${escapeXml(line)}</text>`
  )).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice"><rect width="100%" height="100%" fill="#000"/><g fill="#fff" font-family="ui-monospace,Menlo,Consolas,'Liberation Mono',monospace" font-size="${fontSize}" xml:space="preserve" lengthAdjust="spacingAndGlyphs">${text}</g></svg>\n`;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const images = listImages();

  if (args.has('--check')) {
    const missing = images.filter(({ file }) => !fs.existsSync(asciiPath(file)));
    for (const { file } of missing) console.log(`missing ASCII twin: ${path.relative(root, file)}`);
    console.log(`${images.length - missing.length}/${images.length} images have an ASCII twin.`);
    return;
  }

  let sharp;
  try {
    sharp = require('sharp');
  } catch {
    console.error('sharp is not installed. Run `npm i --no-save sharp` first (render-time only).');
    process.exit(1);
  }

  let rendered = 0;
  for (const image of images) {
    const out = asciiPath(image.file);
    if (!args.has('--force') && fs.existsSync(out) && fs.statSync(out).mtimeMs >= fs.statSync(image.file).mtimeMs) continue;
    fs.writeFileSync(out, await render(sharp, image));
    rendered += 1;
    console.log(`${path.relative(root, out)}`);
  }
  console.log(`rendered ${rendered} of ${images.length}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
