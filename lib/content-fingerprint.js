const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const TTL_MS = 5000;
const cache = new Map();

// Fingerprint des ausgelieferten Stands: Software-Version plus Inhalt aller
// Markdown-Beiträge. K3s und der Hetzner-Fallback bekommen Software und Inhalt
// über getrennte Wege (Flux, cd.yml); gleicher Fingerprint heißt gleicher Stand.
async function computeFingerprint(postsDir, version) {
  const hash = crypto.createHash('sha256');
  hash.update(`version:${version || ''}\n`);
  let names = [];
  try {
    names = (await fs.readdir(postsDir)).filter((name) => name.endsWith('.md')).sort();
  } catch (_error) {
    // Verzeichnis fehlt: Fingerprint nur aus der Version.
  }
  for (const name of names) {
    hash.update(`file:${name}\n`);
    hash.update(await fs.readFile(path.join(postsDir, name)));
  }
  return hash.digest('hex');
}

async function contentFingerprint(postsDir, version, now = Date.now()) {
  const key = `${postsDir}\0${version || ''}`;
  const hit = cache.get(key);
  if (hit && hit.expires > now) return hit.value;
  const value = await computeFingerprint(postsDir, version);
  cache.set(key, { value, expires: now + TTL_MS });
  return value;
}

function fingerprintHandler(postsDirResolver, versionResolver) {
  return async (_req, res) => {
    try {
      const fingerprint = await contentFingerprint(postsDirResolver(), versionResolver());
      res.set('Cache-Control', 'no-store');
      res.json({ fingerprint });
    } catch (_error) {
      res.status(500).json({ error: 'fingerprint_failed' });
    }
  };
}

module.exports = { computeFingerprint, contentFingerprint, fingerprintHandler };
