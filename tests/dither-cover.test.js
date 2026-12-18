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
