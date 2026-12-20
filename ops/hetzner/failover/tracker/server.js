'use strict';
/* global fetch, AbortSignal, URL, setInterval, setTimeout */
// Beobachtet HAProxy (Stats-CSV auf 127.0.0.1:8404 im gemeinsamen Namespace),
// protokolliert Failover/Failback und liefert aggregierte Signale.
//   GET /failover?env=production|staging  nur Failover-Block
//   GET /status?env=production|staging    Status-Payload im Format von kube-status
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const tracker = require('./tracker');
const { createStandby } = require('./standby');

const port = Number.parseInt(process.env.PORT || '8405', 10);
const statsUrl = process.env.HAPROXY_STATS_URL || 'http://127.0.0.1:8404/;csv';
const dataDir = process.env.TRACKER_DATA_DIR || '/data';
const intervalMs = Number.parseInt(process.env.POLL_INTERVAL_MS || '2000', 10);
const BACKENDS = { production: 'blog_origins', staging: 'staging_origins' };
// Ruhender Hetzner-Fallback: K3s gilt erst als bereit, wenn es denselben Stand
// wie Hetzner ausliefert (siehe standby.js).
const ORIGINS = {
  production: {
    host: 'blog.obivan.org',
    k3s: process.env.K3S_PRODUCTION_URL || 'http://10.88.10.2:30888',
    hetzner: process.env.HETZNER_PRODUCTION_URL || 'http://kernel-notes-blog:8080'
  },
  staging: {
    host: 'staging-blog.obivan.org',
    k3s: process.env.K3S_STAGING_URL || 'http://10.88.10.2:30887',
    hetzner: process.env.HETZNER_STAGING_URL || 'http://kernel-notes-staging-blog:8080'
  }
};
const standbyIntervalMs = Number.parseInt(process.env.STANDBY_INTERVAL_MS || '250', 10);
const standby = {};
for (const env of Object.keys(BACKENDS)) standby[env] = createStandby();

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

async function probe(baseUrl, host) {
  try {
    const response = await fetch(`${baseUrl}/healthz/fingerprint`, {
      headers: { Host: host },
      signal: AbortSignal.timeout(400)
    });
    if (!response.ok) return { ok: false };
    const body = await response.json();
    return typeof body.fingerprint === 'string' && body.fingerprint
      ? { ok: true, fingerprint: body.fingerprint }
      : { ok: false };
  } catch (_error) {
    return { ok: false };
  }
}

async function standbyTick() {
  await Promise.all(Object.entries(ORIGINS).map(async ([env, origin]) => {
    const [k3s, hetzner] = await Promise.all([probe(origin.k3s, origin.host), probe(origin.hetzner, origin.host)]);
    standby[env].update(k3s, hetzner);
  }));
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
  // HAProxy-Check für den K3s-Server: 200 nur, wenn K3s gesund ist und denselben Stand wie Hetzner hat.
  if (url.pathname === '/ready') {
    return send(res, standby[env].state.ready ? 200 : 503, { ready: standby[env].state.ready });
  }
  // Gewünschter Zustand des Hetzner-Containers für den Host-Controller.
  if (url.pathname === '/standby') return send(res, 200, { desired: standby[env].state.desired });
  if (url.pathname === '/status') return send(res, 200, statusPayload(env));
  return send(res, 404, { error: 'not_found' });
}).listen(port, '0.0.0.0', () => console.log(`failover-tracker listening on :${port}`));

async function standbyLoop() {
  try { await standbyTick(); } catch (error) { console.error('standby tick failed:', error.message); }
  setTimeout(standbyLoop, standbyIntervalMs);
}

void poll();
void standbyLoop();
setInterval(() => void poll(), intervalMs);
