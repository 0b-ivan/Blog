const jpeg = require('jpeg-js');
const { PNG } = require('pngjs');
const { renderDitherPng, COVER_TONE } = require('../lib/dither-render');

describe('cover halftone renderer', () => {
  it('crops a non-16:9 JPEG to 16:9 and returns a 1-bit PNG', () => {
    const width = 200;
    const height = 200;
    const data = Buffer.alloc(width * height * 4);
    for (let i = 0; i < width * height; i += 1) {
      data[i * 4] = data[(i * 4) + 1] = data[(i * 4) + 2] = (i % width) + 30;
      data[(i * 4) + 3] = 255;
    }
    const buffer = jpeg.encode({ data, width, height }, 90).data;
    const png = PNG.sync.read(renderDitherPng(buffer, 'jpg', 160, { aspect: 16 / 9, method: 'bayer', tone: COVER_TONE }));
    expect(png.width).toBe(160);
    expect(png.height).toBe(90);
    for (let i = 0; i < png.data.length; i += 4) expect([0, 255]).toContain(png.data[i]);
  });
});

describe('screenshot handling in post images', () => {
  const makePng = (draw, width = 400, height = 300) => {
    const png = new PNG({ width, height });
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const [r, g, b] = draw(x, y);
        const i = ((y * width) + x) * 4;
        png.data[i] = r; png.data[i + 1] = g; png.data[i + 2] = b; png.data[i + 3] = 255;
      }
    }
    return PNG.sync.write(png);
  };
  const { looksLikeScreenshot } = require('../lib/dither-render');

  it('keeps a flat UI screenshot as grayscale instead of 1-bit dots', () => {
    const buffer = makePng((x, y) => ((x % 40 < 3 && y % 20 < 8) ? [200, 220, 255] : [20, 30, 60]));
    const png = PNG.sync.read(renderDitherPng(buffer, 'png', 1200, { screenshotWidth: 1200 }));
    expect(png.width).toBe(400);
    const values = new Set();
    for (let i = 0; i < png.data.length; i += 4) values.add(png.data[i]);
    expect([...values].some((v) => v !== 0 && v !== 255)).toBe(true);
  });

  it('still dithers photo-like content', () => {
    let seed = 1;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const buffer = makePng((x, y) => [Math.floor(rnd() * 256), Math.floor(((x + y) / 700) * 255), Math.floor(rnd() * 256)]);
    expect(looksLikeScreenshot(PNG.sync.read(buffer))).toBe(false);
    const png = PNG.sync.read(renderDitherPng(buffer, 'png', 200, { screenshotWidth: 1200 }));
    for (let i = 0; i < png.data.length; i += 4) expect([0, 255]).toContain(png.data[i]);
  });
});
