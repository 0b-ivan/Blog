// Adds intrinsic width/height to local <img> tags that lack them, so the
// browser reserves the right box before the image loads (no layout shift /
// CLS). Reads only the file header; results are cached per path and mtime.
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const cache = new Map();
const MAX_CACHE = 2000;
const HEADER_BYTES = 256 * 1024;

function readHeader(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const buffer = Buffer.alloc(HEADER_BYTES);
    const length = fs.readSync(fd, buffer, 0, HEADER_BYTES, 0);
    return buffer.subarray(0, length);
  } finally {
    fs.closeSync(fd);
  }
}

function pngSize(b) {
  if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47) return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

function gifSize(b) {
  if (b.length < 10 || b.toString('ascii', 0, 3) !== 'GIF') return null;
  return { width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
}

function jpegSize(b) {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < b.length) {
    if (b[offset] !== 0xff) return null;
    const marker = b[offset + 1];
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      offset += 2;
      continue;
    }
    const length = b.readUInt16BE(offset + 2);
    // SOF0..SOF15 except DHT (C4), JPG (C8) and DAC (CC)
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: b.readUInt16BE(offset + 5), width: b.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  return null;
}

function webpSize(b) {
  if (b.length < 30 || b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') return null;
  const chunk = b.toString('ascii', 12, 16);
  if (chunk === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
  if (chunk === 'VP8L') {
    const bits = b.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X') return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
  return null;
}

function svgSize(b) {
  const text = b.toString('utf8');
  const tag = (text.match(/<svg\b[^>]*>/i) || [])[0];
  if (!tag) return null;
  const number = (name) => {
    const value = (tag.match(new RegExp(`\\b${name}\\s*=\\s*["']\\s*([\\d.]+)(px)?\\s*["']`, 'i')) || [])[1];
    return value ? Math.round(Number(value)) : null;
  };
  const width = number('width');
  const height = number('height');
  if (width && height) return { width, height };
  const viewBox = (tag.match(/\bviewBox\s*=\s*["']([^"']+)["']/i) || [])[1];
  if (!viewBox) return null;
  const parts = viewBox.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || !(parts[2] > 0) || !(parts[3] > 0)) return null;
  return { width: Math.round(parts[2]), height: Math.round(parts[3]) };
}

function imageSize(file) {
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    return null;
  }
  if (!stat.isFile()) return null;
  const key = `${file}:${stat.mtimeMs}:${stat.size}`;
  if (cache.has(key)) return cache.get(key);
  let size = null;
  try {
    const header = readHeader(file);
    const ext = path.extname(file).toLowerCase();
    size = ext === '.svg' ? svgSize(header) : (pngSize(header) || jpegSize(header) || webpSize(header) || gifSize(header));
  } catch {
    size = null;
  }
  if (size && !(size.width > 0 && size.height > 0)) size = null;
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
  cache.set(key, size);
  return size;
}

function localFile(src, baseDir) {
  const value = String(src || '').trim();
  if (!value || /^(?:[a-z]+:)?\/\//i.test(value) || /^(data|blob):/i.test(value)) return null;
  let pathname = value.split(/[?#]/)[0];
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const file = path.resolve(baseDir, `.${pathname.startsWith('/') ? '' : '/'}${pathname}`);
  return file.startsWith(baseDir + path.sep) ? file : null;
}

function addImageDimensions(html, baseDir = root) {
  return String(html || '').replace(/<img\b[^>]*>/gi, (tag) => {
    if (/\swidth\s*=/i.test(tag) || /\sheight\s*=/i.test(tag)) return tag;
    const src = (tag.match(/\ssrc\s*=\s*"([^"]*)"/i) || tag.match(/\ssrc\s*=\s*'([^']*)'/i) || [])[1];
    const file = localFile(src, baseDir);
    const size = file && imageSize(file);
    if (!size) return tag;
    return tag.replace(/^<img\b/i, `<img width="${size.width}" height="${size.height}"`);
  });
}

module.exports = { addImageDimensions, imageSize, imageDimensionsTransform: (html) => addImageDimensions(html) };
