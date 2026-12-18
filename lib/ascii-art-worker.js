// Worker thread: decoding a multi-megabyte photo in pure JS takes long
// enough that it must not run on the request event loop.
const { parentPort } = require('node:worker_threads');
const fs = require('node:fs/promises');
const path = require('node:path');
const { renderAsciiSvg } = require('./ascii-art-render');
const { renderDitherPng } = require('./dither-render');
const { rasterizeSvg } = require('./svg-raster');

parentPort.on('message', async ({ id, file, mode, size, options }) => {
  try {
    let buffer = await fs.readFile(file);
    let ext = path.extname(file).slice(1).toLowerCase();
    if (ext === 'svg') {
      // Rasterise at twice the target width so the dither sees real detail.
      buffer = await rasterizeSvg(buffer, size * 2);
      ext = 'png';
    }
    if (mode === 'dither') {
      const png = renderDitherPng(buffer, ext, size, options);
      parentPort.postMessage({ id, body: png, type: 'image/png' });
    } else {
      const svg = renderAsciiSvg(buffer, ext, size, options);
      parentPort.postMessage({ id, body: svg, type: 'image/svg+xml; charset=utf-8' });
    }
  } catch (error) {
    parentPort.postMessage({ id, error: error.message || String(error) });
  }
});
