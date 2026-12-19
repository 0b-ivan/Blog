const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readBuildInfo } = require('../lib/build-info');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
// Software releases exclude infra/kubernetes/staging (staging-only GitOps state),
// so assertions on it only run where it exists.
const hasStagingInfra = fs.existsSync(path.join(root, 'infra/kubernetes/staging/kustomization.yaml'));

// Build once, promote: software images must not carry article content or an
// environment-specific version, otherwise staging and production cannot run the
// same artifact.
describe('software images are content-free', () => {
  const contentCopy = /^COPY\s+(?:--from=\S+\s+)?(posts|snippets|archive|post-history|assets\/posts|assets\/covers)\b/m;

  for (const file of ['Dockerfile', 'Dockerfile.search', 'Dockerfile.pdf']) {
    it(`${file} does not copy article content`, () => {
      const dockerfile = read(file);
      expect(dockerfile).not.toMatch(/^COPY\s+(posts|snippets|archive|post-history)\b/m);
      expect(dockerfile).not.toMatch(contentCopy);
    });
  }

  it('blog and pdf images strip content from assets', () => {
    expect(read('Dockerfile')).toContain('rm -rf assets/posts assets/covers assets/css/article-covers.css');
    expect(read('Dockerfile.pdf')).toContain('rm -rf assets/posts assets/covers assets/css/article-covers.css');
  });

  it.skipIf(!hasStagingInfra)('staging ships content as its own artifact, like production', () => {
    const workflow = read('.github/workflows/cd-staging.yml');
    const kustomization = read('infra/kubernetes/staging/kustomization.yaml');

    expect(workflow).toContain('CONTENT_IMAGE_NAME: kernel-notes-content');
    expect(workflow).toContain('file: ./Dockerfile.content');
    expect(workflow).toContain("'kernel-notes-content'");
    expect(kustomization).toContain('name: ghcr.io/0b-ivan/kernel-notes-content');
    for (const patch of ['blog', 'search', 'pdf']) {
      expect(kustomization).toContain(`path: content-${patch}-patch.yaml`);
      expect(fs.existsSync(path.join(root, `infra/kubernetes/staging/content-${patch}-patch.yaml`))).toBe(true);
    }
  });

  it.skipIf(!hasStagingInfra)('staging version is runtime configuration, not a build argument', () => {
    const workflow = read('.github/workflows/cd-staging.yml');
    const kustomization = read('infra/kubernetes/staging/kustomization.yaml');
    const base = read('infra/kubernetes/base/workloads.yaml');

    expect(workflow).not.toContain('BUILD_VERSION=${{ steps.meta.outputs.build_version }}');
    expect(workflow).toContain('BLOG_VERSION=');
    expect(kustomization).toMatch(/configMapGenerator:[\s\S]*?- name: blog-build-info/);
    expect(kustomization).toMatch(/- BLOG_VERSION=\S+/);
    expect(base).toContain('name: blog-build-info');
    expect(base).toContain('optional: true');
  });

  it('Hetzner staging gets content and version from the environment', () => {
    const compose = read('ops/hetzner/staging/docker-compose.yml');
    const script = read('ops/hetzner/staging/deploy-forced-command.sh');

    expect(compose).toContain('STAGING_CONTENT_IMAGE');
    expect(compose).toContain('BLOG_VERSION: ${STAGING_BLOG_VERSION:-}');
    expect(script).toContain('STAGING_CONTENT_IMAGE');
    expect(script).toContain('STAGING_BLOG_VERSION');
  });

  it('Hetzner production syncs covers because the images no longer carry them', () => {
    const compose = read('docker-compose.prod.yml');
    const deploy = read('.github/workflows/cd.yml');

    expect(compose).toContain('kernel-notes-blog-covers');
    expect(compose).toContain('ARTICLE_COVERS_CSS');
    expect(deploy).toContain('assets/covers');
    expect(deploy).toContain('sync_volume kernel-notes-blog-covers');
  });
});

describe('runtime build info', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-info-'));
  fs.writeFileSync(
    path.join(dir, 'build-info.json'),
    JSON.stringify({ version: '2.4.0', name: 'Baked', release: '2026-12-18T00:00:00Z' })
  );

  it('serves the baked values without overrides', () => {
    expect(readBuildInfo(dir, {})).toEqual({ version: '2.4.0', name: 'Baked', release: '2026-12-18T00:00:00Z' });
  });

  it('lets the environment override version, name and release date', () => {
    expect(
      readBuildInfo(dir, {
        BLOG_VERSION: '2.4.0-staging.7',
        BLOG_RELEASE_NAME: 'Staging',
        BLOG_RELEASED_AT: '2026-12-19T00:00:00Z'
      })
    ).toEqual({ version: '2.4.0-staging.7', name: 'Staging', release: '2026-12-19T00:00:00Z' });
  });

  it('ignores empty overrides and survives a missing file', () => {
    expect(readBuildInfo(dir, { BLOG_VERSION: '  ' }).version).toBe('2.4.0');
    expect(readBuildInfo(path.join(dir, 'missing'), { BLOG_VERSION: '1.0.0' })).toEqual({ version: '1.0.0' });
  });
});
