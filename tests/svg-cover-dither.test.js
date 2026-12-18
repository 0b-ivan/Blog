const { normalizePhotoPath } = require('../lib/ascii-art');
const { rasterizeSvg } = require('../lib/svg-raster');
const { renderDitherPng, COVER_TONE } = require('../lib/dither-render');

describe('SVG covers in the NODE dark mode', () => {
  it('treats SVG covers as renderable, but not SVG diagrams in posts', () => {
    expect(normalizePhotoPath('/assets/covers/demo.svg')).toEqual({ relative: 'assets/covers/demo.svg', kind: 'covers' });
    expect(normalizePhotoPath('/assets/posts/demo/diagram.svg')).toBeNull();
    expect(normalizePhotoPath('/assets/covers/../x.svg')).toBeNull();
  });

  it('rasterises an SVG and dithers it into a non-empty halftone', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#0a1726"/><circle cx="160" cy="90" r="60" fill="#e8f4f8"/></svg>';
    const png = await rasterizeSvg(Buffer.from(svg), 640);
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    const dithered = renderDitherPng(png, 'png', 160, { aspect: 16 / 9, method: 'bayer', tone: COVER_TONE });
    const { PNG } = require('pngjs');
    const image = PNG.sync.read(dithered);
    let white = 0;
    for (let i = 0; i < image.data.length; i += 4) if (image.data[i] > 127) white += 1;
    const share = white / (image.width * image.height);
    expect(share).toBeGreaterThan(0.1);
    expect(share).toBeLessThan(0.6);
  });
});
