// Pure-JS ASCII-art renderer (no native image library in the runtime image).
// Decodes a JPEG/PNG, downsamples by area averaging to a character grid and
// writes an SVG of white monospace glyphs on black: brightness -> density.
const jpeg = require('jpeg-js');
const { PNG } = require('pngjs');

// Short ramp reads as tone at small sizes; long ramps turn into noise.
const RAMP = ' .:-=+*#%@';
const CHAR_ASPECT = 0.55; // monospace glyph width / line height
const CELL_W = 6;
const CELL_H = CELL_W / CHAR_ASPECT;
const GAMMA = 1.4; // >1 darkens mid-tones so subjects separate from bright backgrounds
const MAX_PIXELS = 40e6; // refuse absurd inputs instead of exhausting memory

function decode(buffer, ext) {
  if (/^jpe?g$/i.test(ext)) {
    return jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: MAX_PIXELS / 1e6, maxMemoryUsageInMB: 512 });
  }
  if (/^png$/i.test(ext)) {
    return PNG.sync.read(buffer);
  }
  throw new Error(`unsupported image type: ${ext}`);
}

function luminanceGrid(image, cols, rows) {
  const { width, height, data } = image;
  const grid = new Float32Array(cols * rows);
  for (let gy = 0; gy < rows; gy += 1) {
    const y0 = Math.floor((gy * height) / rows);
    const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * height) / rows));
    for (let gx = 0; gx < cols; gx += 1) {
      const x0 = Math.floor((gx * width) / cols);
      const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * width) / cols));
      let sum = 0;
      let count = 0;
      // Sample at most ~8x8 points per cell; plenty for an average.
      const stepY = Math.max(1, Math.floor((y1 - y0) / 8));
      const stepX = Math.max(1, Math.floor((x1 - x0) / 8));
      for (let y = y0; y < y1; y += stepY) {
        for (let x = x0; x < x1; x += stepX) {
          const i = ((y * width) + x) * 4;
          const alpha = data[i + 3] / 255; // transparent areas render black
          sum += ((0.2126 * data[i]) + (0.7152 * data[i + 1]) + (0.0722 * data[i + 2])) * alpha;
          count += 1;
        }
      }
      grid[(gy * cols) + gx] = sum / count / 255;
    }
  }
  return grid;
}

function percentile(sorted, p) {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

function toneMap(grid, cols, rows) {
  const sorted = Float32Array.from(grid).sort();
  const lo = percentile(sorted, 0.01);
  const span = Math.max(1e-3, percentile(sorted, 0.99) - lo);
  const norm = grid.map((v) => Math.min(1, Math.max(0, (v - lo) / span)));

  // Light unsharp mask on the grid: keeps edges (glasses, outlines) legible.
  const out = new Float32Array(norm.length);
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      let blur = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const yy = y + dy;
          const xx = x + dx;
          if (yy < 0 || yy >= rows || xx < 0 || xx >= cols) continue;
          blur += norm[(yy * cols) + xx];
          n += 1;
        }
      }
      const v = norm[(y * cols) + x];
      const sharpened = v + (0.8 * (v - (blur / n)));
      const contrasted = (sharpened * 1.25) - 0.08;
      out[(y * cols) + x] = Math.min(1, Math.max(0, contrasted)) ** GAMMA;
    }
  }
  return out;
}

function escapeXml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderAsciiSvg(buffer, ext, cols) {
  const image = decode(buffer, ext);
  if (!image.width || !image.height || image.width * image.height > MAX_PIXELS) {
    throw new Error('image too large or empty');
  }
  const rows = Math.max(8, Math.round(cols * (image.height / image.width) * CHAR_ASPECT));
  const levels = toneMap(luminanceGrid(image, cols, rows), cols, rows);

  const width = cols * CELL_W;
  const height = Math.round(rows * CELL_H);
  const fontSize = (CELL_H * 0.9).toFixed(2);
  let text = '';
  for (let y = 0; y < rows; y += 1) {
    let line = '';
    for (let x = 0; x < cols; x += 1) {
      line += RAMP[Math.round(levels[(y * cols) + x] * (RAMP.length - 1))];
    }
    text += `<text y="${((y + 0.82) * CELL_H).toFixed(1)}" textLength="${width}">${escapeXml(line)}</text>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice"><rect width="100%" height="100%" fill="#000"/><g fill="#fff" font-family="ui-monospace,Menlo,Consolas,'Liberation Mono',monospace" font-size="${fontSize}" xml:space="preserve" lengthAdjust="spacingAndGlyphs">${text}</g></svg>\n`;
}

module.exports = { renderAsciiSvg, RAMP };
