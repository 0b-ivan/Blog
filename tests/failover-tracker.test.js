const tracker = require('../ops/hetzner/failover/tracker/tracker');
const { sanitizedKubernetesStatus } = require('../lib/kubernetes-status');

const csv = (k3s, hetzner) => [
  '# pxname,svname,qcur,qmax,scur,smax,slim,stot,bin,bout,dreq,dresp,ereq,econ,eresp,wretr,wredis,status',
  `blog_origins,FRONTEND,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,OPEN`,
  `blog_origins,k3s,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,${k3s}`,
  `blog_origins,hetzner,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,${hetzner}`
].join('\n');

describe('failover tracker', () => {
  it('reads server states from the HAProxy CSV', () => {
    const rows = tracker.parseHaproxyCsv(csv('DOWN', 'UP'));
    expect(tracker.serverUp(rows, 'blog_origins', 'k3s')).toBe(false);
    expect(tracker.serverUp(rows, 'blog_origins', 'hetzner')).toBe(true);
    expect(tracker.serverUp(rows, 'missing', 'k3s')).toBeNull();
    expect(tracker.serverUp(tracker.parseHaproxyCsv(csv('UP', 'no check')), 'blog_origins', 'hetzner')).toBe(true);
  });

  it('records failover and failback with outage duration', () => {
    const state = tracker.emptyState();
    expect(tracker.observe(state, { k3sUp: true, hetznerUp: true }, new Date('2026-12-19T06:00:00Z'))).toBe(true);
    expect(state.events).toEqual([]);
    expect(tracker.observe(state, { k3sUp: true, hetznerUp: true }, new Date('2026-12-19T06:00:02Z'))).toBe(false);

    tracker.observe(state, { k3sUp: false, hetznerUp: true }, new Date('2026-12-19T06:10:00Z'));
    tracker.observe(state, { k3sUp: true, hetznerUp: true }, new Date('2026-12-19T06:25:30Z'));

    expect(state.events).toEqual([
      { type: 'failback', at: '2026-12-19T06:25:30.000Z', durationMs: 930000 },
      { type: 'failover', at: '2026-12-19T06:10:00.000Z' }
    ]);
    const view = tracker.publicView(state, { k3sUp: true, hetznerUp: true });
    expect(view.activeOrigin).toBe('k3s');
    expect(view.lastFailoverAt).toBe('2026-12-19T06:10:00.000Z');
    expect(view.lastFailbackAt).toBe('2026-12-19T06:25:30.000Z');
  });

  it('records a total outage separately and keeps the K3s outage start', () => {
    const state = tracker.emptyState();
    tracker.observe(state, { k3sUp: true, hetznerUp: true }, new Date('2026-12-19T06:00:00Z'));
    tracker.observe(state, { k3sUp: false, hetznerUp: true }, new Date('2026-12-19T06:01:00Z'));
    tracker.observe(state, { k3sUp: false, hetznerUp: false }, new Date('2026-12-19T06:02:00Z'));
    tracker.observe(state, { k3sUp: false, hetznerUp: true }, new Date('2026-12-19T06:03:00Z'));
    expect(state.events.map((event) => event.type)).toEqual(['recovery', 'outage', 'failover']);
    tracker.observe(state, { k3sUp: true, hetznerUp: true }, new Date('2026-12-19T06:05:00Z'));
    expect(state.events[0]).toMatchObject({ type: 'failback', durationMs: 240000 });
  });

  it('caps the event log', () => {
    const state = tracker.emptyState();
    let up = true;
    for (let i = 0; i < 120; i += 1) {
      tracker.observe(state, { k3sUp: up, hetznerUp: true }, new Date(Date.UTC(2026, 11, 19, 0, i)));
      up = !up;
    }
    expect(state.events.length).toBe(tracker.MAX_EVENTS);
  });
});

describe('failover block in the public status', () => {
  it('passes only aggregated failover signals', () => {
    const payload = sanitizedKubernetesStatus({
      status: 'degraded',
      environment: 'production',
      orchestrator: 'Docker Compose',
      workloads: [],
      failover: {
        activeOrigin: 'hetzner',
        since: '2026-12-19T06:10:00.000Z',
        origins: [
          { name: 'k3s', state: 'down', address: '10.88.10.2:30888' },
          { name: 'hetzner', state: 'up', address: 'kernel-notes-blog' }
        ],
        events: [
          { type: 'failover', at: '2026-12-19T06:10:00.000Z', host: '10.88.10.2' },
          { type: 'bogus', at: '2026-12-19T06:11:00.000Z' }
        ],
        secret: 'must-not-leak'
      }
    });
    expect(payload.orchestrator).toBe('Docker Compose');
    expect(payload.failover.activeOrigin).toBe('hetzner');
    expect(payload.failover.events).toEqual([{ type: 'failover', at: '2026-12-19T06:10:00.000Z' }]);
    expect(JSON.stringify(payload)).not.toMatch(/10\.88|must-not-leak|kernel-notes-blog/);
  });

  it('omits the block when the upstream sends none', () => {
    expect(sanitizedKubernetesStatus({ status: 'operational' }).failover).toBeUndefined();
  });
});
