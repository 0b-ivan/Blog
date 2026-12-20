const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { createStandby } = require('../ops/hetzner/failover/tracker/standby');
const { computeFingerprint } = require('../lib/content-fingerprint');

const up = (fingerprint) => ({ ok: true, fingerprint });
const down = { ok: false };

describe('failover standby', () => {
  it('keeps k3s out until it serves the same state as hetzner, then pauses hetzner', () => {
    const s = createStandby({ stableMs: 1000, graceMs: 5000 });
    expect(s.update(up('old'), up('new'), 0)).toMatchObject({ ready: false, desired: 'run' });
    expect(s.update(up('new'), up('new'), 100)).toMatchObject({ ready: true, desired: 'run' });
    expect(s.update(up('new'), down, 600)).toMatchObject({ ready: true, desired: 'run' });
    expect(s.update(up('new'), down, 1200)).toMatchObject({ ready: true, desired: 'pause' });
  });

  it('resumes hetzner immediately when k3s fails or drifts', () => {
    const s = createStandby({ stableMs: 0, graceMs: 5000 });
    s.update(up('a'), up('a'), 0);
    expect(s.update(up('a'), down, 10).desired).toBe('pause');
    expect(s.update(down, down, 20)).toMatchObject({ ready: false, desired: 'run' });
    s.update(up('a'), down, 30);
    expect(s.update(up('b'), down, 40)).toMatchObject({ ready: false, desired: 'run' });
  });

  it('never blocks k3s forever when hetzner stays silent after a tracker restart', () => {
    const s = createStandby({ stableMs: 0, graceMs: 5000 });
    expect(s.update(up('a'), down, 0)).toMatchObject({ ready: false, desired: 'run' });
    const late = s.update(up('a'), down, 6000);
    expect(late).toMatchObject({ ready: true, desired: 'run' });
  });
});

describe('content fingerprint', () => {
  it('changes with post content and version only', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-'));
    fs.writeFileSync(path.join(dir, 'a.md'), 'eins');
    const first = await computeFingerprint(dir, '1.0.0');
    expect(await computeFingerprint(dir, '1.0.0')).toBe(first);
    expect(await computeFingerprint(dir, '1.0.1')).not.toBe(first);
    fs.writeFileSync(path.join(dir, 'a.md'), 'zwei');
    expect(await computeFingerprint(dir, '1.0.0')).not.toBe(first);
  });
});
