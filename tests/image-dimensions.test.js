const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PNG } = require('pngjs');
const { addImageDimensions } = require('../lib/image-dimensions');

describe('image dimensions against layout shift', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'imgdim-'));
  const png = new PNG({ width: 40, height: 30 });
  fs.writeFileSync(path.join(dir, 'a.png'), PNG.sync.write(png));
  fs.writeFileSync(path.join(dir, 'b.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 661"></svg>');

  it('adds intrinsic width and height to local images', () => {
    expect(addImageDimensions('<img src="/a.png?v=1" alt="">', dir)).toBe('<img width="40" height="30" src="/a.png?v=1" alt="">');
    expect(addImageDimensions('<img src="/b.svg" alt="">', dir)).toContain('width="1280" height="661"');
  });

  it('leaves remote, missing, escaping and already sized images alone', () => {
    for (const html of [
      '<img src="https://example.com/a.png">',
      '<img src="/missing.png">',
      '<img src="/../../etc/passwd">',
      '<img width="10" src="/a.png">'
    ]) {
      expect(addImageDimensions(html, dir)).toBe(html);
    }
  });
});
