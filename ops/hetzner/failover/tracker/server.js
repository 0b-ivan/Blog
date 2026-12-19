'use strict';
/* global fetch, AbortSignal, URL, setInterval */
// Beobachtet HAProxy (Stats-CSV auf 127.0.0.1:8404 im gemeinsamen Namespace),
// protokolliert Failover/Failback und liefert aggregierte Signale.
//   GET /failover?env=production|staging  nur Failover-Block
//   GET /status?env=production|staging    Status-Payload im Format von kube-status
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const tracker = require('./tracker');

const port = Number.parseInt(process.env.PORT || '8405', 10);
const statsUrl = process.env.HAPROXY_STATS_URL || 'http://127.0.0.1:8404/;csv';
const dataDir = process.env.TRACKER_DATA_DIR || '/data';
const intervalMs = Number.parseInt(process.env.POLL_INTERVAL_MS || '2000', 10);
const BACKENDS = { production: 'blog_origins', staging: 'staging_origins' };

const states = {};
const last = {};
for (const env of Object.keys(BACKENDS)) {
  states[env] = tracker.emptyState();
  last[env] = { k3sUp: null, hetznerUp: null };
  try {
    const saved = JSON.parse(fs.readFileSync(path.join(dataDir, `${env}.json`), 'utf8'));
    if (saved && Array.isArray(saved.events)) states[env] = { ...states[env], ...saved };
  } catch (_error) { /* erster Start */ }
}

function persist(env) {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    const file = path.join(dataDir, `${env}.json`);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(states[env]));
    fs.renameSync(`${file}.tmp`, file);
  } catch (error) {
    console.error('persist failed:', error.message);
  }
}

let haproxyReachable = false;
async function poll() {
  try {
    const response = await fetch(statsUrl, { signal: AbortSignal.timeout(1500) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const rows = tracker.parseHaproxyCsv(await response.text());
    haproxyReachable = true;
    for (const [env, backend] of Object.entries(BACKENDS)) {
      last[env] = {
        k3sUp: tracker.serverUp(rows, backend, 'k3s'),
        hetznerUp: tracker.serverUp(rows, backend, 'hetzner')
      };
      if (last[env].k3sUp === null && last[env].hetznerUp === null) continue;
      if (tracker.observe(states[env], last[env])) persist(env);
    }
  } catch (error) {
    haproxyReachable = false;
    console.error('haproxy poll failed:', error.message);
  }
}

function statusPayload(env) {
  const failover = tracker.publicView(states[env], last[env]);
  const serving = failover.activeOrigin !== 'none' && haproxyReachable;
  return {
    status: !serving ? 'unavailable' : (failover.activeOrigin === 'k3s' ? 'operational' : 'degraded'),
    environment: env,
    orchestrator: 'Docker Compose',
    kubernetesApi: 'unreachable',
    updatedAt: new Date().toISOString(),
    workloads: [{
      name: 'Blog',
      desired: 1,
      ready: last[env].hetznerUp ? 1 : 0,
      status: last[env].hetznerUp ? 'operational' : 'degraded'
    }],
    failover
  };
}

function send(res, code, body) {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(body));
}

http.createServer((req, res) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'method_not_allowed' });
  const url = new URL(req.url, 'http://x');
  const env = url.searchParams.get('env') === 'staging' ? 'staging' : 'production';
  if (url.pathname === '/healthz') return send(res, 200, { status: 'ok' });
  if (url.pathname === '/failover') {
    return send(res, 200, tracker.publicView(states[env], last[env]));
  }
  if (url.pathname === '/status') return send(res, 200, statusPayload(env));
  return send(res, 404, { error: 'not_found' });
}).listen(port, '0.0.0.0', () => console.log(`failover-tracker listening on :${port}`));

void poll();
setInterval(() => void poll(), intervalMs);
