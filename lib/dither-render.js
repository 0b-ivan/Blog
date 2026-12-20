// 1-bit dithering for photos in the NODE dark mode: black and white dots only.
// Pure JS like the ASCII renderer (no native image library in the runtime).
// The result is a small grayscale PNG at reduced resolution; CSS scales it
// up with image-rendering: pixelated so the dots stay crisp and visible.
const { PNG } = require('pngjs');
const { decode, sampleGrid, backdropMask, fillRows } = require('./ascii-art-render');

const MAX_PIXELS = 40e6;
const GAMMA = 1.15; // slightly darker mid-tones: dots on black read cleaner

// Area-averaged luminance at the target size (transparent -> black).
function downsample(image, width, height) {
  const { data } = image;
  const out = new Float32Array(width * height);
  for (let ty = 0; ty < height; ty += 1) {
    const y0 = Math.floor((ty * image.height) / height);
    const y1 = Math.max(y0 + 1, Math.floor(((ty + 1) * image.height) / height));
    for (let tx = 0; tx < width; tx += 1) {
      const x0 = Math.floor((tx * image.width) / width);
      const x1 = Math.max(x0 + 1, Math.floor(((tx + 1) * image.width) / width));
      let sum = 0;
      let count = 0;
      const stepY = Math.max(1, Math.floor((y1 - y0) / 4));
      const stepX = Math.max(1, Math.floor((x1 - x0) / 4));
      for (let y = y0; y < y1; y += stepY) {
        for (let x = x0; x < x1; x += stepX) {
          const i = ((y * image.width) + x) * 4;
          sum += ((0.2126 * data[i]) + (0.7152 * data[i + 1]) + (0.0722 * data[i + 2])) * (data[i + 3] / 255);
          count += 1;
        }
      }
      out[(ty * width) + tx] = sum / count / 255;
    }
  }
  return out;
}

function percentile(sorted, p) {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

// Atkinson dithering: spreads 6/8 of the error, so highlights and shadows
// stay clean instead of filling with stray dots (Floyd-Steinberg looks muddier).
function atkinson(values, width, height, mask = null) {
  const out = new Uint8Array(values.length);
  const spread = [[1, 0], [2, 0], [-1, 1], [0, 1], [1, 1], [0, 2]];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width) + x;
      // Backdrop stays black and neither takes nor passes on error, or the
      // silhouette grows bright streaks along its outline.
      if (mask && mask[i]) continue;
      const on = values[i] >= 0.5;
      out[i] = on ? 255 : 0;
      const error = (values[i] - (on ? 1 : 0)) / 8;
      for (const [dx, dy] of spread) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx >= 0 && xx < width && yy < height && !(mask && mask[(yy * width) + xx])) values[(yy * width) + xx] += error;
      }
    }
  }
  return out;
}

// Anti-aliased outlines leave one-pixel slivers of wall colour outside the
// backdrop mask; on black they show up as bright streaks. Drop subject pixels
// that have backdrop both above and below, or both left and right.
function despeckle(mask, width, height) {
  const masked = (x, y) => x >= 0 && y >= 0 && x < width && y < height && mask[(y * width) + x] === 1;
  for (let pass = 0; pass < 2; pass += 1) {
    const drop = [];
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (mask[(y * width) + x]) continue;
        if ((masked(x, y - 1) && masked(x, y + 1)) || (masked(x - 1, y) && masked(x + 1, y))) drop.push((y * width) + x);
      }
    }
    for (const i of drop) mask[i] = 1;
  }
  // Then shave one pixel off the outline: those pixels mix in the wall
  // colour and would draw a bright rim around the person.
  const rim = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (mask[(y * width) + x]) continue;
      if (masked(x, y - 1) || masked(x, y + 1) || masked(x - 1, y) || masked(x + 1, y)) rim.push((y * width) + x);
    }
  }
  for (const i of rim) mask[i] = 1;
  return mask;
}

// Ordered 4x4 Bayer dither: a regular halftone grid that never shimmers.
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
function bayer(values, width, height) {
  const out = new Uint8Array(values.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width) + x;
      out[i] = values[i] > (BAYER4[((y & 3) * 4) + (x & 3)] + 0.5) / 16 ? 255 : 0;
    }
  }
  return out;
}

function threshold(values, level = 0.6) {
  return Uint8Array.from(values, (v) => (v > level ? 255 : 0));
}

// Unsharp mask (box blur, radius 2): crisper outlines before going 1-bit.
function sharpen(values, width, height, amount) {
  if (!amount) return values;
  const out = new Float32Array(values.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      let count = 0;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < width && yy < height) {
            sum += values[(yy * width) + xx];
            count += 1;
          }
        }
      }
      const i = (y * width) + x;
      out[i] = values[i] + (amount * (values[i] - (sum / count)));
    }
  }
  return out;
}

// Centre crop to a target aspect ratio (cover-style), before downsampling.
function cropToAspect(image, aspect) {
  if (!aspect) return image;
  const current = image.width / image.height;
  if (Math.abs(current - aspect) < 0.01) return image;
  const width = current > aspect ? Math.round(image.height * aspect) : image.width;
  const height = current > aspect ? image.height : Math.round(image.width / aspect);
  const left = (image.width - width) >> 1;
  const top = (image.height - height) >> 1;
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    // jpeg-js returns a Uint8Array (no Buffer#copy), so use set/subarray.
    const start = (((top + y) * image.width) + left) * 4;
    data.set(image.data.subarray(start, start + (width * 4)), y * width * 4);
  }
  return { width, height, data };
}

// Cover illustrations: the lower `blackPoint` share of tones (mostly the
// flat, often bright background) goes black, so only the subject is dotted.
const COVER_TONE = { blackPoint: 0.45, whitePoint: 0.97, gamma: 1.4, sharpen: 0.7 };

// Screenshots (UI, text, diagrams) are made of few, flat colours; photos are
// not. Dithering destroys small text, so these are kept as plain grayscale.
function looksLikeScreenshot(image) {
  const { data, width, height } = image;
  const stepX = Math.max(1, Math.floor(width / 300));
  const stepY = Math.max(1, Math.floor(height / 300));
  const colours = new Set();
  let pairs = 0;
  let identical = 0;
  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x + 1 < width; x += stepX) {
      const i = ((y * width) + x) * 4;
      colours.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
      pairs += 1;
      if (data[i] === data[i + 4] && data[i + 1] === data[i + 5] && data[i + 2] === data[i + 6]) identical += 1;
    }
  }
  // Measured on real articles: screenshots 0.97-0.99 identical neighbours and
  // <0.3 % distinct colours; photos (even dark or smooth ones, JPEG) stay
  // below 0.5 and above 8 %.
  return pairs > 0 && identical / pairs > 0.85 && colours.size / pairs < 0.02;
}

function renderGrayPng(image, targetWidth) {
  const width = Math.min(targetWidth, image.width);
  const height = Math.max(1, Math.round(width * (image.height / image.width)));
  const lum = downsample(image, width, height);
  const png = new PNG({ width, height, colorType: 0, inputColorType: 0, bitDepth: 8, inputHasAlpha: false });
  png.data = Buffer.from(lum.map((v) => Math.round(v * 255)));
  return PNG.sync.write(png, { colorType: 0, inputColorType: 0, bitDepth: 8, inputHasAlpha: false });
}

function renderDitherPng(buffer, ext, targetWidth, { portrait = false, aspect = 0, method = 'atkinson', tone: toneOptions = null, screenshotWidth = 0 } = {}) {
  const decoded = decode(buffer, ext);
  if (!decoded.width || !decoded.height || decoded.width * decoded.height > MAX_PIXELS) {
    throw new Error('image too large or empty');
  }
  const image = cropToAspect(decoded, aspect);
  if (screenshotWidth && looksLikeScreenshot(image)) return renderGrayPng(image, screenshotWidth);
  const width = Math.min(targetWidth, image.width);
  const height = Math.max(1, Math.round(width * (image.height / image.width)));
  let lum = downsample(image, width, height);
  let mask = null;
  if (portrait) {
    // Studio portrait: the flat backdrop goes black, only the person is dotted.
    const grid = sampleGrid(image, width, height);
    mask = backdropMask(grid.rgb, width, height);
    if (mask) mask = despeckle(fillRows(mask, width, height), width, height);
    lum = grid.lum;
  }
  const subject = mask ? lum.filter((_, i) => !mask[i]) : lum;

  const levels = toneOptions || { blackPoint: 0.01, whitePoint: 0.99, gamma: GAMMA, sharpen: 0 };
  const sorted = Float32Array.from(subject.length ? subject : lum).sort();
  const lo = percentile(sorted, levels.blackPoint);
  const span = Math.max(1e-3, percentile(sorted, levels.whitePoint) - lo);
  const sharp = sharpen(lum, width, height, levels.sharpen);
  const tone = sharp.map((v, i) => (mask && mask[i] ? 0 : Math.min(1, Math.max(0, (v - lo) / span)) ** levels.gamma));
  const bits = method === 'bayer'
    ? bayer(tone, width, height)
    : method === 'threshold'
      ? threshold(tone)
      : atkinson(tone, width, height, mask);

  const png = new PNG({ width, height, colorType: 0, inputColorType: 0, bitDepth: 8, inputHasAlpha: false });
  png.data = Buffer.from(bits);
  return PNG.sync.write(png, { colorType: 0, inputColorType: 0, bitDepth: 8, inputHasAlpha: false });
}

module.exports = { renderDitherPng, looksLikeScreenshot, COVER_TONE };
