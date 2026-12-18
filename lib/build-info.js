const fs = require('node:fs');
const path = require('node:path');

// build-info.json is written into the image at build time and only describes
// the software artifact. Version, release name and release date belong to the
// environment that runs the artifact (staging, production, Hetzner), so they
// can be overridden at runtime. This is what lets one image be built once in
// staging and promoted unchanged to production.
const OVERRIDES = [
  ['version', 'BLOG_VERSION'],
  ['name', 'BLOG_RELEASE_NAME'],
  ['release', 'BLOG_RELEASED_AT']
];

function readBuildInfo(root, env = process.env) {
  let info = {};
  try {
    info = JSON.parse(fs.readFileSync(path.join(root, 'build-info.json'), 'utf8'));
  } catch (_error) {
    // Local development has no build-info.json.
  }
  if (info === null || typeof info !== 'object' || Array.isArray(info)) info = {};

  const merged = { ...info };
  for (const [key, variable] of OVERRIDES) {
    const value = String(env[variable] ?? '').trim();
    if (value) merged[key] = value;
  }
  return merged;
}

function buildInfoHandler(root) {
  return (_req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.json(readBuildInfo(root));
  };
}

module.exports = { readBuildInfo, buildInfoHandler };
