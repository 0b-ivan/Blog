const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

// Production runs the images staging built and verified. Nothing is rebuilt.
describe('staging to production promotion', () => {
  it('K3s production does not build software images', () => {
    const workflow = read('.github/workflows/cd-k8s-production.yml');
    for (const file of ['Dockerfile', 'Dockerfile.search', 'Dockerfile.pdf', 'Dockerfile.status']) {
      expect(workflow).not.toContain(`file: ./${file}\n`);
    }
    // Only the one-time content bootstrap may still build.
    expect(workflow.match(/docker\/build-push-action/g) || []).toHaveLength(1);
    expect(workflow).toContain('file: ./Dockerfile.content');
  });

  it('refuses pins the release workflow did not promote and verifies the image exists', () => {
    const workflow = read('.github/workflows/cd-k8s-production.yml');
    expect(workflow).toContain('# promoted-release: v${wanted_version} ');
    expect(workflow).toContain('docker manifest inspect');
    expect(workflow).toContain('is not pinned to a promoted image');
  });

  it('release workflow pins the staging-verified images and checks the software matches', () => {
    const workflow = read('.github/workflows/release-production.yml');
    expect(workflow).toContain('infra/kubernetes/staging/kustomization.yaml');
    expect(workflow).toContain('Staging images are not one coherent build');
    expect(workflow).toContain('Software changed after the verified staging build');
    expect(workflow).toContain('# promoted-release: v');
    expect(workflow).toContain('Promoted images (built and verified on staging)');
  });

  it('production version is environment configuration', () => {
    const kustomization = read('infra/kubernetes/production/kustomization.yaml');
    const workflow = read('.github/workflows/cd-k8s-production.yml');
    for (const name of ['BLOG_VERSION', 'BLOG_RELEASE_NAME', 'BLOG_RELEASED_AT']) {
      expect(kustomization).toMatch(new RegExp(`name: ${name}\\n\\s+value: "[^"]*"`));
      expect(workflow).toContain(name);
    }
  });

  it('Hetzner production receives version and release data from the promoted pins', () => {
    const compose = read('docker-compose.prod.yml');
    const deploy = read('.github/workflows/cd.yml');
    expect(compose).toContain('BLOG_VERSION: ${BLOG_VERSION:-}');
    expect(deploy).toContain('BLOG_RELEASE_NAME_B64');
    expect(deploy).toContain('BLOG_RELEASED_AT');
  });
});
