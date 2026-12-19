const overall = document.getElementById('status-overall');
const dot = document.getElementById('status-dot');
const environment = document.getElementById('status-environment');
const orchestrator = document.getElementById('status-orchestrator');
const build = document.getElementById('status-build');
const updated = document.getElementById('status-updated');
const workloads = document.getElementById('status-workloads');
const origin = document.getElementById('status-origin');
const originCard = document.getElementById('status-origin-card');
const failoverSection = document.getElementById('failover-section');
const failoverOrigins = document.getElementById('failover-origins');
const failoverEvents = document.getElementById('failover-events');
const refresh = document.getElementById('status-refresh');
const chaosSection = document.getElementById('chaos-experiment-section');
const chaosExperiment = document.getElementById('chaos-experiment');

const ORIGIN_LABELS = { k3s: 'Heim-Cluster (K3s)', hetzner: 'Hetzner-Fallback', none: 'Kein Origin erreichbar' };
const ORIGIN_STATE_LABELS = { up: 'Erreichbar', down: 'Nicht erreichbar', unknown: 'Unbekannt' };

function labelStatus(value, failover) {
  if (value === 'degraded' && failover?.activeOrigin === 'hetzner') return 'Fallback aktiv: Hetzner liefert aus';
  if (value === 'operational') return 'Alle Systeme betriebsbereit';
  if (value === 'degraded') return 'Eingeschränkter Betrieb';
  return 'Status nicht verfügbar';
}

function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '–';
  return new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'medium' }).format(date);
}

function formatSpan(milliseconds) {
  const seconds = Math.round(Number(milliseconds) / 1000);
  if (!Number.isFinite(seconds) || seconds < 0) return '–';
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ${seconds % 60} s`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

function renderFailover(failover) {
  if (!failover || !Array.isArray(failover.origins)) {
    failoverSection.hidden = true;
    failoverOrigins.innerHTML = '';
    failoverEvents.innerHTML = '';
    return;
  }
  failoverSection.hidden = false;
  const cards = failover.origins.map((item) => `
    <article class="status-card status-card--${item.state === 'up' ? 'operational' : 'degraded'}">
      <span class="status-label">${escapeHtml(ORIGIN_LABELS[item.name] || item.name)}</span>
      <strong>${escapeHtml(ORIGIN_STATE_LABELS[item.state] || ORIGIN_STATE_LABELS.unknown)}</strong>
    </article>`);
  cards.push(`
    <article class="status-card">
      <span class="status-label">Letztes Failover</span>
      <strong>${failover.lastFailoverAt ? formatDateTime(failover.lastFailoverAt) : 'Keines erfasst'}</strong>
    </article>
    <article class="status-card">
      <span class="status-label">Letztes Failback</span>
      <strong>${failover.lastFailbackAt ? formatDateTime(failover.lastFailbackAt) : 'Keines erfasst'}</strong>
    </article>`);
  failoverOrigins.innerHTML = cards.join('');

  const text = {
    failover: 'Failover: Hetzner übernimmt',
    failback: 'Failback: Heim-Cluster liefert wieder aus',
    outage: 'Ausfall: kein Origin erreichbar',
    recovery: 'Hetzner liefert wieder aus'
  };
  failoverEvents.innerHTML = failover.events.length
    ? failover.events.map((event) => `
      <li class="status-event status-event--${escapeHtml(event.type)}">
        <time datetime="${escapeHtml(event.at)}">${formatDateTime(event.at)}</time>
        <span>${escapeHtml(text[event.type] || event.type)}${event.type === 'failback' && event.durationMs ? ` (nach ${formatSpan(event.durationMs)} Fallback)` : ''}</span>
      </li>`).join('')
    : '<li class="status-event">Keine Umschaltungen erfasst.</li>';
}

function formatEnvironment(value) {
  if (value === 'production') return 'Production';
  if (value === 'staging') return 'Staging';
  return 'Unbekannt';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '–';
  return new Intl.DateTimeFormat('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  }).format(date);
}

function renderWorkloads(items) {
  if (!Array.isArray(items) || !items.length) {
    workloads.innerHTML = '<article class="status-card status-card--unavailable"><p>Keine Workload-Daten verfügbar.</p></article>';
    return;
  }

  workloads.innerHTML = items.map((item) => {
    const state = item.status === 'operational' ? 'operational' : 'degraded';
    return `
      <article class="status-card status-workload-card status-card--${state}">
        <div>
          <span class="status-label">${escapeHtml(item.name)}</span>
          <strong>${escapeHtml(item.ready)} / ${escapeHtml(item.desired)} Ready</strong>
        </div>
        <span class="status-pill">${state === 'operational' ? 'Operational' : 'Degraded'}</span>
      </article>
    `;
  }).join('');
}

function formatDuration(value) {
  const milliseconds = Number(value);
  if (!Number.isFinite(milliseconds)) return '–';
  return `${(milliseconds / 1000).toFixed(2)} s`;
}

function renderChaosExperiment(experiment) {
  const allowedExperiments = [
    'single-blog-pod-delete',
    'repeated-blog-pod-delete',
    'search-restart-under-load'
  ];
  if (!experiment || !allowedExperiments.includes(experiment.experiment)) {
    chaosSection.hidden = true;
    chaosExperiment.innerHTML = '';
    return;
  }

  chaosSection.hidden = false;
  const searchRestart = experiment.experiment === 'search-restart-under-load';
  const repeated = experiment.experiment === 'repeated-blog-pod-delete';
  const result = experiment.outcome === 'aborted'
    ? `Abgebrochen (${experiment.failureReason || experiment.failureStage || 'runtime'})`
    : (experiment.passed ? 'Bestanden' : 'Fehlgeschlagen');
  const search = experiment.searchReachableAfter ? 'Erreichbar' : 'Nicht erreichbar';
  const recovery = repeated || searchRestart
    ? experiment.maxRecoveryTimeMs
    : experiment.recoveryTimeMs;
  const recoveryLabel = searchRestart
    ? 'Search Recovery'
    : (repeated ? 'Max. Recovery' : 'Recovery');
  const iterations = repeated
    ? `${experiment.completedIterations} / ${experiment.iterationCount}`
    : '1 / 1';
  const minimumReady = searchRestart
    ? `${experiment.minimumReadyPods} / 1`
    : `${experiment.minimumReadyPods} / 3`;

  const searchFailureCard = searchRestart
    ? `
    <article class="status-card">
      <span class="status-label">Search-Fehler</span>
      <strong>${escapeHtml(experiment.searchFailures)} / ${escapeHtml(experiment.searchChecks)}</strong>
    </article>`
    : '';

  chaosExperiment.innerHTML = `
    <article class="status-card">
      <span class="status-label">Ergebnis</span>
      <strong>${escapeHtml(result)}</strong>
    </article>
    <article class="status-card">
      <span class="status-label">${recoveryLabel}</span>
      <strong>${formatDuration(recovery)}</strong>
    </article>
    <article class="status-card">
      <span class="status-label">Durchläufe</span>
      <strong>${escapeHtml(iterations)}</strong>
    </article>
    ${searchFailureCard}
    <article class="status-card">
      <span class="status-label">${searchRestart ? 'Blog HTTP-Fehler' : 'HTTP-Fehler'}</span>
      <strong>${escapeHtml(experiment.httpFailures)}</strong>
    </article>
    <article class="status-card">
      <span class="status-label">${searchRestart ? 'Minimum Search Ready' : 'Minimum Ready'}</span>
      <strong>${escapeHtml(minimumReady)}</strong>
    </article>
    <article class="status-card">
      <span class="status-label">Search danach</span>
      <strong>${search}</strong>
    </article>
    <article class="status-card">
      <span class="status-label">Experiment</span>
      <strong>${formatTime(experiment.completedAt)}</strong>
    </article>
  `;
}

async function loadStatus() {
  refresh.disabled = true;
  try {
    const [statusResponse, buildResponse] = await Promise.all([
      fetch('/api/kubernetes-status', { cache: 'no-store' }),
      fetch('/build-info.json', { cache: 'no-store' })
    ]);

    const status = await statusResponse.json();
    const buildInfo = buildResponse.ok ? await buildResponse.json() : {};

    const state = statusResponse.ok ? status.status : 'unavailable';
    overall.textContent = labelStatus(state, status.failover);
    dot.dataset.state = state;
    origin.textContent = status.failover ? (ORIGIN_LABELS[status.failover.activeOrigin] || '–') : '–';
    originCard.hidden = !status.failover;
    renderFailover(status.failover);
    environment.textContent = formatEnvironment(status.environment);
    orchestrator.textContent = status.orchestrator || 'K3s';
    build.textContent = buildInfo.version || '–';
    updated.textContent = formatTime(status.updatedAt);
    renderWorkloads(status.workloads);
    renderChaosExperiment(status.lastChaosExperiment);
  } catch (_error) {
    overall.textContent = labelStatus('unavailable');
    dot.dataset.state = 'unavailable';
    updated.textContent = formatTime(new Date().toISOString());
    renderWorkloads([]);
    renderChaosExperiment(null);
  } finally {
    refresh.disabled = false;
  }
}

refresh.addEventListener('click', () => void loadStatus());
void loadStatus();
window.setInterval(() => void loadStatus(), 10_000);
