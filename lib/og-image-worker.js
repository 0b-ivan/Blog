// Worker thread for Open Graph cards: decoding and dithering the cover in
// pure JS plus the resvg render take a few hundred ms, too long for the
// request event loop.
const { parentPort } = require('node:worker_threads');
const fs = require('node:fs/promises');
const path = require('node:path');
const { renderOgPng } = require('./og-image-render');

parentPort.on('message', async ({ id, card, coverFile }) => {
  try {
    let cover = null;
    if (coverFile) {
      try {
        cover = { buffer: await fs.readFile(coverFile), ext: path.extname(coverFile).slice(1) };
      } catch {
        cover = null; // missing cover: text-only card
      }
    }
    const png = await renderOgPng(card, cover);
    parentPort.postMessage({ id, body: png });
  } catch (error) {
    parentPort.postMessage({ id, error: error.message || String(error) });
  }
});
