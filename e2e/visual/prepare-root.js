#!/usr/bin/env node
// Builds a throwaway copy of the app whose content is replaced by the fixtures
// in ./fixtures. Visual baselines must not change when an article is
// published, so nothing from posts/, archive/, snippets/ or the content asset
// folders reaches the screenshots. Code, CSS, templates and config are copied
// as they are in the checkout under test.
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..', '..');
const fixtures = path.join(__dirname, 'fixtures');
const target = path.resolve(process.argv[2] || process.env.VISUAL_ROOT || '/tmp/kernel-notes-visual-root');

// Content folders, replaced by fixtures. post-history is generated, stays empty.
const CONTENT = new Map([
  ['posts', 'posts'],
  ['archive', 'archive'],
  ['post-history', null],
  ['assets/covers', 'covers'],
  ['assets/posts', 'assets-posts']
]);
const SKIP = new Set(['.git', 'node_modules', 'coverage', '.data', '.cache', 'rag', 'e2e', 'ops', 'infra', 'chaos-monkey', 'status-monitor', 'docs', 'tests', 'media']);

function copyTree(from, to, relative = '') {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const rel = relative ? `${relative}/${entry.name}` : entry.name;
    if (!relative && SKIP.has(entry.name)) continue;
    if (CONTENT.has(rel)) continue;
    if (rel === 'snippets' && entry.isDirectory()) {
      // Keep the snippet page and its code, drop every per-article snippet folder.
      fs.mkdirSync(path.join(to, 'snippets'), { recursive: true });
      for (const file of fs.readdirSync(path.join(from, 'snippets'), { withFileTypes: true })) {
        if (file.isFile()) fs.copyFileSync(path.join(from, 'snippets', file.name), path.join(to, 'snippets', file.name));
      }
      continue;
    }
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) copyTree(src, dst, rel);
    else if (entry.isFile()) fs.copyFileSync(src, dst);
    // Root stylesheets are relative symlinks into assets/css: keep them as links.
    else if (entry.isSymbolicLink()) fs.symlinkSync(fs.readlinkSync(src), dst);
  }
}

fs.rmSync(target, { recursive: true, force: true });
copyTree(repoRoot, target);

for (const [dest, fixture] of CONTENT) {
  const dst = path.join(target, dest);
  fs.mkdirSync(dst, { recursive: true });
  if (fixture) fs.cpSync(path.join(fixtures, fixture), dst, { recursive: true });
}
fs.cpSync(path.join(fixtures, 'snippets'), path.join(target, 'snippets'), { recursive: true });

// Runtime dependencies come from the checkout (npm ci at repo root).
fs.symlinkSync(path.join(repoRoot, 'node_modules'), path.join(target, 'node_modules'), 'dir');

console.log(`visual root ready: ${target}`);
