// Pure-JS ASCII-art renderer (no native image library in the runtime image).
// Decodes a JPEG/PNG, downsamples it to a character grid and writes an SVG of
// white monospace glyphs on black. Brightness and edges become glyph density;
// a homogeneous backdrop (studio portraits, flat illustrations) is cut out and
// stays black, so only the subject is drawn in characters.
const jpeg = require('jpeg-js');
const { PNG } = require('pngjs');

// Shown small, a glyph's shape is invisible and only its ink coverage counts.
// Classic ASCII tops out at ~35% coverage ('@'), so faces flatten into grey
// texture. Shade blocks continue the ramp to full white: ASCII texture in the
// shadows, real tone in the highlights. All are monospace in common fonts.
const RAMP = ' .:-=+\u2591\u2592\u2593\u2588';
const CHAR_ASPECT = 0.55; // monospace glyph width / line height
const CELL_W = 6;
const CELL_H = CELL_W / CHAR_ASPECT;
const MAX_PIXELS = 40e6; // refuse absurd inputs instead of exhausting memory

// Backdrop detection: a cell counts as backdrop when its colour distance (0..1)
// to the border colour stays within the border's own spread (noise, vignette),
// clamped so skin in front of a similar-coloured wall is never eaten. At least
// BACKDROP_MIN_BORDER of the border must match, or nothing is removed.
const BACKDROP_TOLERANCE_MIN = 0.012;
const BACKDROP_TOLERANCE_MAX = 0.06;
const BACKDROP_MIN_BORDER = 0.55;
const EDGE_WEIGHT = 0.15; // light touch: strong edges draw hard rings
const TONE_GAMMA = 0.9;
const SHADOW_CUTOFF = 0.1; // near-black stays black instead of becoming dots
const SUBJECT_FLOOR = 0.04;
// Large-radius unsharp mask: brings out eyes, glasses, mouth and nose shading
// inside an evenly lit face, which a global curve flattens.
const LOCAL_CONTRAST = 1.2;

function decode(buffer, ext) {
  if (/^jpe?g$/i.test(ext)) {
    return jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: MAX_PIXELS / 1e6, maxMemoryUsageInMB: 512 });
  }
  if (/^png$/i.test(ext)) {
    return PNG.sync.read(buffer);
  }
  throw new Error(`unsupported image type: ${ext}`);
}

// Area-averaged RGB + luminance per character cell (transparent -> black).
function sampleGrid(image, cols, rows) {
  const { width, height, data } = image;
  const rgb = new Float32Array(cols * rows * 3);
  const lum = new Float32Array(cols * rows);
  for (let gy = 0; gy < rows; gy += 1) {
    const y0 = Math.floor((gy * height) / rows);
    const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * height) / rows));
    for (let gx = 0; gx < cols; gx += 1) {
      const x0 = Math.floor((gx * width) / cols);
      const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * width) / cols));
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      // Sample at most ~8x8 points per cell; plenty for an average.
      const stepY = Math.max(1, Math.floor((y1 - y0) / 8));
      const stepX = Math.max(1, Math.floor((x1 - x0) / 8));
      for (let y = y0; y < y1; y += stepY) {
        for (let x = x0; x < x1; x += stepX) {
          const i = ((y * width) + x) * 4;
          const alpha = data[i + 3] / 255;
          r += data[i] * alpha;
          g += data[i + 1] * alpha;
          b += data[i + 2] * alpha;
          count += 1;
        }
      }
      const cell = (gy * cols) + gx;
      rgb[cell * 3] = r / count / 255;
      rgb[(cell * 3) + 1] = g / count / 255;
      rgb[(cell * 3) + 2] = b / count / 255;
      lum[cell] = (0.2126 * rgb[cell * 3]) + (0.7152 * rgb[(cell * 3) + 1]) + (0.0722 * rgb[(cell * 3) + 2]);
    }
  }
  return { rgb, lum };
}

function median(values) {
  const sorted = Float32Array.from(values).sort();
  return sorted[Math.floor(sorted.length / 2)];
}

// Flood-fills the backdrop from the image border. Returns null when the border
// is not one homogeneous colour (a photo of a scene has no backdrop to remove).
function backdropMask(rgb, cols, rows) {
  const border = [];
  for (let x = 0; x < cols; x += 1) border.push(x, ((rows - 1) * cols) + x);
  for (let y = 1; y < rows - 1; y += 1) border.push(y * cols, (y * cols) + cols - 1);

  const ref = [0, 1, 2].map((c) => median(border.map((cell) => rgb[(cell * 3) + c])));
  const distance = (cell) => Math.hypot(
    rgb[cell * 3] - ref[0],
    rgb[(cell * 3) + 1] - ref[1],
    rgb[(cell * 3) + 2] - ref[2]
  ) / Math.sqrt(3);

  const spread = Float32Array.from(border.map(distance)).sort();
  if (percentile(spread, BACKDROP_MIN_BORDER) > BACKDROP_TOLERANCE_MAX) return null;
  const tolerance = Math.min(
    BACKDROP_TOLERANCE_MAX,
    Math.max(BACKDROP_TOLERANCE_MIN, 1.5 * percentile(spread, BACKDROP_MIN_BORDER))
  );
  const seeds = border.filter((cell) => distance(cell) <= tolerance);

  const mask = new Uint8Array(cols * rows);
  const stack = [...seeds];
  for (const cell of seeds) mask[cell] = 1;
  while (stack.length) {
    const cell = stack.pop();
    const x = cell % cols;
    const y = (cell - x) / cols;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= cols || yy >= rows) continue;
      const next = (yy * cols) + xx;
      if (mask[next] || distance(next) > tolerance) continue;
      mask[next] = 1;
      stack.push(next);
    }
  }
  return mask;
}

function percentile(sorted, p) {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

// Sobel gradient magnitude on the luminance grid: outlines, glasses, hairline.
function edges(lum, cols, rows) {
  const out = new Float32Array(lum.length);
  const at = (x, y) => lum[(Math.min(rows - 1, Math.max(0, y)) * cols) + Math.min(cols - 1, Math.max(0, x))];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const gx = (at(x + 1, y - 1) + (2 * at(x + 1, y)) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + (2 * at(x - 1, y)) + at(x - 1, y + 1));
      const gy = (at(x - 1, y + 1) + (2 * at(x, y + 1)) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + (2 * at(x, y - 1)) + at(x + 1, y - 1));
      out[(y * cols) + x] = Math.hypot(gx, gy);
    }
  }
  return out;
}

// Portraits: everything between the outermost subject cells of a row is
// subject. Skin in shadow can match the wall colour exactly; without this the
// neck would get holes. Not for screenshots or scenes (multiple objects).
function fillRows(mask, cols, rows) {
  for (let y = 0; y < rows; y += 1) {
    let first = -1;
    let last = -1;
    for (let x = 0; x < cols; x += 1) {
      if (!mask[(y * cols) + x]) {
        if (first < 0) first = x;
        last = x;
      }
    }
    for (let x = first + 1; x < last; x += 1) mask[(y * cols) + x] = 0;
  }
  return mask;
}

// Box-blurred mean of the subject around each cell (backdrop cells ignored).
function localMean(values, mask, cols, rows, radius) {
  const sum = new Float64Array((cols + 1) * (rows + 1));
  const cnt = new Float64Array((cols + 1) * (rows + 1));
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const cell = (y * cols) + x;
      const use = mask && mask[cell] ? 0 : 1;
      const i = ((y + 1) * (cols + 1)) + x + 1;
      sum[i] = (values[cell] * use) + sum[i - 1] + sum[i - cols - 1] - sum[i - cols - 2];
      cnt[i] = use + cnt[i - 1] + cnt[i - cols - 1] - cnt[i - cols - 2];
    }
  }
  const out = new Float32Array(values.length);
  for (let y = 0; y < rows; y += 1) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(rows, y + radius + 1);
    for (let x = 0; x < cols; x += 1) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(cols, x + radius + 1);
      const at = (arr) => arr[(y1 * (cols + 1)) + x1] - arr[(y0 * (cols + 1)) + x1] - arr[(y1 * (cols + 1)) + x0] + arr[(y0 * (cols + 1)) + x0];
      const n = at(cnt);
      out[(y * cols) + x] = n > 0 ? at(sum) / n : values[(y * cols) + x];
    }
  }
  return out;
}

function toneMap({ rgb, lum }, cols, rows, { portrait = false } = {}) {
  let mask = backdropMask(rgb, cols, rows);
  if (mask && portrait) mask = fillRows(mask, cols, rows);
  const subject = mask ? lum.filter((_, cell) => !mask[cell]) : lum;
  // Stretch contrast over the subject only, so a bright backdrop does not
  // squeeze the face into the dark half of the ramp.
  const sorted = Float32Array.from(subject.length ? subject : lum).sort();
  const lo = percentile(sorted, 0.02);
  const span = Math.max(1e-3, percentile(sorted, 0.98) - lo);

  const grad = edges(lum, cols, rows);
  const gradSorted = Float32Array.from(grad).sort();
  const gradScale = Math.max(1e-3, percentile(gradSorted, 0.97));

  const base = lum.map((v) => Math.min(1, Math.max(0, (v - lo) / span)));
  const local = localMean(base, mask, cols, rows, Math.max(2, Math.round(cols / 30)));

  const out = new Float32Array(lum.length);
  for (let cell = 0; cell < lum.length; cell += 1) {
    if (mask && mask[cell]) continue; // backdrop stays empty
    const tone = Math.min(1, Math.max(0, base[cell] + (LOCAL_CONTRAST * (base[cell] - local[cell]))));
    const edge = Math.min(1, grad[cell] / gradScale);
    const value = Math.min(1, (0.85 * (tone ** TONE_GAMMA)) + (EDGE_WEIGHT * edge * edge));
    // With a cut-out backdrop the subject keeps a faint floor, so dark areas
    // (hair, a black shirt) read as part of the silhouette, not as holes.
    if (mask) out[cell] = SUBJECT_FLOOR + ((1 - SUBJECT_FLOOR) * value);
    else out[cell] = value < SHADOW_CUTOFF ? 0 : value;
  }
  return out;
}

function escapeXml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderAsciiSvg(buffer, ext, cols, options = {}) {
  const image = decode(buffer, ext);
  if (!image.width || !image.height || image.width * image.height > MAX_PIXELS) {
    throw new Error('image too large or empty');
  }
  const rows = Math.max(8, Math.round(cols * (image.height / image.width) * CHAR_ASPECT));
  const levels = toneMap(sampleGrid(image, cols, rows), cols, rows, options);

  const width = cols * CELL_W;
  const height = Math.round(rows * CELL_H);
  const fontSize = (CELL_H * 0.9).toFixed(2);
  let text = '';
  for (let y = 0; y < rows; y += 1) {
    let line = '';
    for (let x = 0; x < cols; x += 1) {
      line += RAMP[Math.round(levels[(y * cols) + x] * (RAMP.length - 1))];
    }
    // Spaces become NBSP: SVG collapses runs of ordinary spaces (xml:space is
    // deprecated and ignored in places), and textLength would then spread the
    // remaining glyphs across the row. lengthAdjust is not inherited, so it
    // sits on every <text>.
    text += `<text y="${((y + 0.82) * CELL_H).toFixed(1)}" textLength="${width}" lengthAdjust="spacingAndGlyphs">${escapeXml(line).replace(/ /g, '\u00a0')}</text>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice"><rect width="100%" height="100%" fill="#000"/><g fill="#fff" font-family="ui-monospace,Menlo,Consolas,'Liberation Mono',monospace" font-size="${fontSize}" style="white-space:pre">${text}</g></svg>\n`;
}

module.exports = { renderAsciiSvg, decode, sampleGrid, backdropMask, fillRows, RAMP };
