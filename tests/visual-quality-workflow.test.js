const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/visual-quality.yml'), 'utf8');
const visualPackage = JSON.parse(fs.readFileSync(path.join(root, 'e2e/visual/package.json'), 'utf8'));
const visualLock = JSON.parse(fs.readFileSync(path.join(root, 'e2e/visual/package-lock.json'), 'utf8'));

describe('Visual Quality workflow', () => {
  const images = [...workflow.matchAll(/^\s*image:\s*(\S+)/gm)].map((match) => match[1]);

  it('runs every job in the Playwright image, pinned by digest', () => {
    expect(images.length).toBeGreaterThanOrEqual(2);
    for (const image of images) {
      expect(image).toMatch(/^mcr\.microsoft\.com\/playwright:v[\d.]+-noble@sha256:[0-9a-f]{64}$/);
    }
    expect(new Set(images).size).toBe(1);
  });

  it('keeps the image in lockstep with @playwright/test (baselines depend on it)', () => {
    const tag = images[0].match(/:v([\d.]+)-noble@/)[1];
    expect(visualPackage.devDependencies['@playwright/test']).toBe(tag);
    expect(visualLock.packages['node_modules/@playwright/test'].version).toBe(tag);
  });

  it('never depends on article content', () => {
    for (const contentPath of ['posts/**', 'archive/**', 'snippets/**', 'assets/posts/**', 'assets/covers/**']) {
      expect(workflow).toContain(`- '${contentPath}'`);
    }
    const prepare = fs.readFileSync(path.join(root, 'e2e/visual/prepare-root.js'), 'utf8');
    for (const folder of ["'posts'", "'archive'", "'assets/covers'", "'assets/posts'"]) {
      expect(prepare).toContain(folder);
    }
  });

  it('stays read-only', () => {
    expect(workflow).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(workflow).not.toMatch(/contents: write|pull-requests: write/);
  });

  it('has a baseline for every view in every project', () => {
    const { VIEWS } = require('../e2e/visual/views');
    const projects = ['desktop-hell', 'desktop-dunkel', 'mobil-hell', 'mobil-dunkel'];
    const missing = [];
    for (const project of projects) {
      for (const view of VIEWS) {
        const file = path.join(root, 'e2e/visual/__screenshots__', project, `${view.name}.png`);
        if (!fs.existsSync(file)) missing.push(`${project}/${view.name}.png`);
      }
    }
    expect(missing).toEqual([]);
  });
});
