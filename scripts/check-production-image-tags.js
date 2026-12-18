const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const hetznerPath = path.join(root, '.github', 'workflows', 'cd.yml');
const k3sPath = path.join(root, '.github', 'workflows', 'cd-k8s-production.yml');

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

function outputValue(workflow, key, source) {
  const prefix = `echo "${key}=`;
  const line = workflow.split(/\r?\n/).find((candidate) => candidate.includes(prefix));
  if (!line) {
    throw new Error(`${source}: missing ${key} output`);
  }

  const start = line.indexOf(prefix) + prefix.length;
  const end = line.indexOf('"', start);
  if (end === -1) {
    throw new Error(`${source}: malformed ${key} output`);
  }

  return line.slice(start, end);
}

function expect(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

const hetzner = read(hetznerPath);
const k3s = read(k3sPath);

// Build once, promote: cd-staging.yml builds the software images, the release PR
// pins them in the production kustomization, and K3s production only publishes
// those pins. Neither K3s production nor Hetzner may build software images.
for (const dockerfile of ['Dockerfile', 'Dockerfile.search', 'Dockerfile.pdf', 'Dockerfile.status']) {
  expect(
    !k3s.includes(`file: ./${dockerfile}\n`),
    `K3s production must promote the staging-verified image, not build ${dockerfile}`
  );
}
expect(
  k3s.includes('# promoted-release: v'),
  'K3s production must refuse image pins that the release workflow did not promote'
);

expect(
  !hetzner.includes('docker/build-push-action'),
  'Hetzner (cd.yml) must not build images; it deploys the K3s production pins'
);
expect(
  !/packages:\s*write/.test(hetzner),
  'Hetzner (cd.yml) must not have packages: write'
);
expect(
  hetzner.includes('origin/production-gitops:infra/kubernetes/production/kustomization.yaml'),
  'Hetzner (cd.yml) must resolve images from the production-gitops pins'
);

expect(
  k3s.includes('BUILD_VERSION="${BLOG_VERSION}"'),
  'K3s production must expose the clean SemVer release version'
);
expect(
  !k3s.includes('BUILD_VERSION="${BLOG_VERSION}+${SHORT_SHA}"'),
  'K3s production must not expose commit metadata as the product version'
);

console.log('Production images: staging builds <sha>, K3s promotes and Hetzner deploys the same pinned images.');
