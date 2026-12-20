'use strict';
// Reine Logik des Failover-Trackers: HAProxy-CSV lesen, aktiven Origin
// bestimmen, Failover/Failback als Ereignisse festhalten. Keine IPs, keine
// Servernamen außer den Rollen k3s und hetzner.

const MAX_EVENTS = 50;
const EVENT_TYPES = new Set(['failover', 'failback', 'outage', 'recovery']);

function parseHaproxyCsv(text) {
  const lines = String(text || '').split('\n').filter(Boolean);
  if (!lines.length) return [];
  const header = lines[0].replace(/^#\s*/, '').split(',');
  const col = (name) => header.indexOf(name);
  const pxname = col('pxname');
  const svname = col('svname');
  const status = col('status');
  if (pxname < 0 || svname < 0 || status < 0) return [];
  return lines.slice(1).map((line) => {
    const cells = line.split(',');
    return { backend: cells[pxname], server: cells[svname], status: cells[status] || '' };
  });
}

// "UP", "UP 1/2" (rise läuft), "NOLB" gelten als nutzbar; DOWN/MAINT nicht.
function serverUp(rows, backend, server) {
  const row = rows.find((item) => item.backend === backend && item.server === server);
  if (!row) return null;
  return /^(UP|NOLB|no check)/.test(row.status);
}

function activeOrigin(k3sUp, hetznerUp) {
  if (k3sUp) return 'k3s';
  if (hetznerUp) return 'hetzner';
  return 'none';
}

function emptyState() {
  return { origin: null, since: null, k3sDownSince: null, events: [] };
}

function pushEvent(state, event) {
  state.events.unshift(event);
  if (state.events.length > MAX_EVENTS) state.events.length = MAX_EVENTS;
}

// Verarbeitet eine Beobachtung. Gibt true zurück, wenn sich etwas geändert hat.
function observe(state, { k3sUp, hetznerUp }, now = new Date()) {
  const origin = activeOrigin(k3sUp, hetznerUp);
  const at = now.toISOString();
  if (state.origin === origin) return false;

  const previous = state.origin;
  if (previous === null) {
    // Erste Beobachtung: Baseline, kein Ereignis (außer K3s fehlt schon).
    state.origin = origin;
    state.since = at;
    if (origin !== 'k3s') state.k3sDownSince = at;
    return true;
  }

  if (previous === 'k3s') {
    state.k3sDownSince = at;
    pushEvent(state, { type: origin === 'hetzner' ? 'failover' : 'outage', at });
  } else if (origin === 'k3s') {
    const downSince = state.k3sDownSince ? Date.parse(state.k3sDownSince) : NaN;
    const durationMs = Number.isFinite(downSince) ? Math.max(0, now.getTime() - downSince) : 0;
    pushEvent(state, { type: 'failback', at, durationMs });
    state.k3sDownSince = null;
  } else {
    // zwischen hetzner und none gewechselt, K3s bleibt weg
    pushEvent(state, { type: origin === 'none' ? 'outage' : 'recovery', at });
  }
  state.origin = origin;
  state.since = at;
  return true;
}

function publicView(state, { k3sUp, hetznerUp }) {
  const lastOf = (type) => state.events.find((event) => event.type === type)?.at || '';
  return {
    activeOrigin: state.origin || activeOrigin(k3sUp, hetznerUp),
    since: state.since || '',
    origins: [
      { name: 'k3s', state: k3sUp === null ? 'unknown' : (k3sUp ? 'up' : 'down') },
      { name: 'hetzner', state: hetznerUp === null ? 'unknown' : (hetznerUp ? 'up' : 'down') }
    ],
    lastFailoverAt: lastOf('failover'),
    lastFailbackAt: lastOf('failback'),
    events: state.events.slice(0, 10).map((event) => ({
      type: EVENT_TYPES.has(event.type) ? event.type : 'outage',
      at: event.at,
      ...(event.type === 'failback' ? { durationMs: event.durationMs || 0 } : {})
    }))
  };
}

module.exports = { parseHaproxyCsv, serverUp, activeOrigin, emptyState, observe, publicView, MAX_EVENTS };
