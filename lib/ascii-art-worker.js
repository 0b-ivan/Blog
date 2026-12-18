// Worker thread: decoding a multi-megabyte photo in pure JS takes long
// enough that it must not run on the request event loop.
const { parentPort } = require('node:worker_threads');
const fs = require('node:fs/promises');
const path = require('node:path');
const { renderAsciiSvg } = require('./ascii-art-render');

parentPort.on('message', async ({ id, file, cols, options }) => {
  try {
    const buffer = await fs.readFile(file);
    const svg = renderAsciiSvg(buffer, path.extname(file).slice(1), cols, options);
    parentPort.postMessage({ id, svg });
  } catch (error) {
    parentPort.postMessage({ id, error: error.message || String(error) });
  }
});
