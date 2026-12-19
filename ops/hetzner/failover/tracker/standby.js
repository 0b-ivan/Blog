'use strict';
// Entscheidungslogik für den ruhenden Hetzner-Fallback.
//
// Solange K3s denselben Stand wie Hetzner ausliefert, ruht der Hetzner-Container
// (docker pause, Wiederaufnahme ~100 ms). Hetzner läuft sofort wieder, sobald K3s
// nicht gesund ist oder einen anderen Stand hat. Es wird nie pausiert, solange
// K3s nicht bereit ist; zusammen mit der Regel, K3s bei kaputtem Hetzner nicht
// zu sperren, sind nie beide Backends down.

const STABLE_BEFORE_PAUSE_MS = 10000;
const UNKNOWN_GRACE_MS = 15000;

function createStandby(options = {}) {
  const stableMs = options.stableMs ?? STABLE_BEFORE_PAUSE_MS;
  const graceMs = options.graceMs ?? UNKNOWN_GRACE_MS;
  const state = { hetznerFingerprint: null, readySince: null, unknownSince: null, ready: false, desired: 'run' };

  // k3s und hetzner: { ok, fingerprint }. hetzner.ok ist false, solange der
  // Container pausiert ist oder nicht antwortet.
  function update(k3s, hetzner, now = Date.now()) {
    if (hetzner && hetzner.ok && hetzner.fingerprint) {
      state.hetznerFingerprint = hetzner.fingerprint;
      state.unknownSince = null;
    }

    if (!k3s || !k3s.ok || !k3s.fingerprint) {
      state.ready = false;
      state.readySince = null;
      state.desired = 'run';
      return { ...state };
    }

    let ready;
    let mayPause = true;
    if (state.hetznerFingerprint !== null) {
      ready = state.hetznerFingerprint === k3s.fingerprint;
    } else {
      // Stand von Hetzner unbekannt (Neustart des Trackers). Hetzner laufen
      // lassen, damit er antworten kann. Bleibt er stumm, ist er kaputt und
      // sperrt K3s nicht.
      state.desired = 'run';
      mayPause = false;
      if (state.unknownSince === null) state.unknownSince = now;
      ready = now - state.unknownSince >= graceMs;
    }

    state.ready = ready;
    if (!ready || !mayPause) {
      state.readySince = null;
      if (!ready) state.desired = 'run';
      return { ...state };
    }
    if (state.readySince === null) state.readySince = now;
    state.desired = now - state.readySince >= stableMs ? 'pause' : 'run';
    return { ...state };
  }

  return { update, state };
}

module.exports = { createStandby, STABLE_BEFORE_PAUSE_MS, UNKNOWN_GRACE_MS };
