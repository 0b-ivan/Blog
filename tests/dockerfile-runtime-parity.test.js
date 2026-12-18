const fs = require('node:fs');
const path = require('node:path');

// The blog image installs node_modules in a build stage and copies them into a
// distroless runtime. Both stages must use the same Node major and libc, or
// the first native addon breaks at runtime. Dependabot opens major bumps per
// stage, so this guard fails a PR that moves only one of them.
describe('blog Dockerfile', () => {
  const dockerfile = fs.readFileSync(path.join(__dirname, '..', 'Dockerfile'), 'utf8');

  it('builds node_modules on the same Node major and libc as the runtime', () => {
    const build = dockerfile.match(/^FROM node:(\d+)-([a-z0-9-]+?)(?:@sha256:[a-f0-9]+)?\s+AS app-deps$/m);
    const runtime = dockerfile.match(/^FROM gcr\.io\/distroless\/nodejs(\d+)-debian(\d+)/m);

    expect(build, 'app-deps build stage').not.toBeNull();
    expect(runtime, 'distroless runtime stage').not.toBeNull();
    expect(build[1]).toBe(runtime[1]);
    expect(build[2]).not.toMatch(/alpine/);
    const debianCodenames = { 12: 'bookworm', 13: 'trixie' };
    expect(build[2]).toContain(debianCodenames[runtime[2]]);
  });
});
