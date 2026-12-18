// Rasterises an SVG to PNG with resvg-wasm, so vector covers can go through
// the same 1-bit dithering as photos in the NODE dark mode.
const fs = require('node:fs');
const path = require('node:path');

let ready = null;
async function loadResvg() {
  const resvg = require('@resvg/resvg-wasm');
  if (!ready) {
    const wasm = path.join(path.dirname(require.resolve('@resvg/resvg-wasm')), 'index_bg.wasm');
    ready = resvg.initWasm(fs.readFileSync(wasm)).catch((error) => {
      if (!/already initialized/i.test(String(error && error.message))) throw error;
    });
  }
  await ready;
  return resvg.Resvg;
}

async function rasterizeSvg(buffer, width) {
  const Resvg = await loadResvg();
  const rendered = new Resvg(Buffer.from(buffer).toString('utf8'), {
    fitTo: { mode: 'width', value: width },
    background: '#000000',
    font: { loadSystemFonts: false }
  }).render();
  return Buffer.from(rendered.asPng());
}

module.exports = { rasterizeSvg };
