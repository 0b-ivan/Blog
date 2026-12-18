(() => {
  const article = document.querySelector('.post-page[data-post-slug]');
  if (!article) return;

  const slug = article.dataset.postSlug;
  const content = article.querySelector('.terminal-content');
  const terminal = content?.closest('.terminal-post');
  const metricNodes = (name) => [...document.querySelectorAll(`[data-article-metric="${name}"]`)];
  const likeButton = document.querySelector('[data-article-like]');
  const likeIcon = document.querySelector('[data-like-icon]');
  const likeLabel = document.querySelector('[data-like-label]');
  const shareButton = document.querySelector('[data-article-share]');
  const actionStatus = document.querySelector('[data-article-action-status]');
  const engagement = document.querySelector('.article-engagement');
  const progress = document.querySelector('[data-reading-progress]');
  const progressBar = document.querySelector('[data-reading-progress-bar]');
  const siteHeader = document.querySelector('.site-header');
  const tagToggle = document.querySelector('[data-tag-toggle]');
  const extraTags = [...document.querySelectorAll('[data-extra-tag]')];
  if (!slug || !content) return;

  const likedKey = `kernel-notes:liked:${slug}`;

  function hasLiked() {
    try {
      return window.localStorage.getItem(likedKey) === '1';
    } catch (_error) {
      return false;
    }
  }

  function rememberLike() {
    try {
      window.localStorage.setItem(likedKey, '1');
    } catch (_error) {
      // The like still counts even when browser storage is unavailable.
    }
  }

  function setActionStatus(message) {
    if (!actionStatus) return;
    actionStatus.textContent = message;
  }

  const thresholds = new Set();
  let lastActivity = Date.now();
  let pendingActiveSeconds = 0;
  let completed = false;
  let currentProgressPercent = 0;

  function render(metrics) {
    metricNodes('views').forEach((node) => { node.textContent = String(metrics.views || 0); });
    metricNodes('likes').forEach((node) => { node.textContent = String(metrics.likes || 0); });
  }

  async function request(url, options) {
    const response = await fetch(url, {
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      ...options
    });
    return response.ok ? response.json() : null;
  }

  function event(payload) {
    const body = JSON.stringify({ ...payload, slug });
    if (navigator.sendBeacon && payload.type === 'article_active') {
      return navigator.sendBeacon('/api/analytics/event', new Blob([body], { type: 'application/json' }));
    }
    void request('/api/analytics/event', { method: 'POST', body });
    return true;
  }

  function markActivity() {
    lastActivity = Date.now();
  }

  function activeNow() {
    return document.visibilityState === 'visible' && Date.now() - lastActivity < 30_000;
  }

  function flushActive() {
    if (pendingActiveSeconds <= 0) return;
    const seconds = pendingActiveSeconds;
    pendingActiveSeconds = 0;
    event({ type: 'article_active', seconds });
  }

  function terminalIsMaximized() {
    return Boolean(terminal?.classList.contains('is-maximized'));
  }

  // Reading progress: a 2px bar right under the header (at the top edge once
  // the header has scrolled away on phones). No widget, no animation.
  function applyProgressState() {
    const safePercent = Math.max(0, Math.min(100, Number(currentProgressPercent) || 0));
    if (progressBar) progressBar.style.transform = `scaleX(${safePercent / 100})`;
    if (progress) {
      progress.setAttribute('aria-valuenow', String(safePercent));
      progress.classList.toggle('is-visible', safePercent > 0);
      const headerBottom = siteHeader && !terminalIsMaximized()
        ? Math.max(0, siteHeader.getBoundingClientRect().bottom)
        : 0;
      progress.style.top = `${Math.round(headerBottom)}px`;
    }
  }

  function updateProgress(percent) {
    currentProgressPercent = Math.max(0, Math.min(100, Number(percent) || 0));
    applyProgressState();
  }

  function checkScroll() {
    const total = Math.max(1, content.scrollHeight);
    let seen;
    let articleEnded;

    if (terminalIsMaximized()) {
      const terminalRect = terminal.getBoundingClientRect();
      const contentRect = content.getBoundingClientRect();
      const contentStart = terminal.scrollTop + (contentRect.top - terminalRect.top);
      const viewportBottom = terminal.scrollTop + terminal.clientHeight;
      seen = Math.min(total, Math.max(0, viewportBottom - contentStart));
      articleEnded = seen >= total - 2;
    } else {
      const rect = content.getBoundingClientRect();
      seen = Math.min(total, Math.max(0, window.innerHeight - rect.top));
      articleEnded = Boolean(
        engagement && engagement.getBoundingClientRect().top <= window.innerHeight * 0.92
      );
    }

    const measuredPercent = Math.round((seen / total) * 100);
    const percent = articleEnded ? 100 : measuredPercent;
    updateProgress(percent);

    [25, 50, 75, 90, 100].forEach((threshold) => {
      if (percent < threshold || thresholds.has(threshold)) return;
      thresholds.add(threshold);
      const isCompletion = threshold >= 90 && !completed;
      if (isCompletion) completed = true;
      event({ type: 'article_scroll', percent: threshold, completed: isCompletion });
    });
  }

  function syncLikeState() {
    const liked = hasLiked();
    if (!likeButton) return;
    likeButton.setAttribute('aria-pressed', String(liked));
    likeButton.classList.toggle('is-liked', liked);
    if (likeIcon) likeIcon.textContent = liked ? '♥' : '♡';
    if (likeLabel) likeLabel.textContent = liked ? 'Gefällt dir' : 'Gefällt mir';
  }

  ['scroll', 'pointerdown', 'keydown', 'touchstart'].forEach((name) => {
    window.addEventListener(name, markActivity, { passive: true });
  });
  window.addEventListener('scroll', checkScroll, { passive: true });
  window.addEventListener('resize', checkScroll, { passive: true });

  if (terminal) {
    terminal.addEventListener('scroll', () => {
      markActivity();
      if (terminalIsMaximized()) checkScroll();
    }, { passive: true });
  }

  window.addEventListener('kernel-notes:terminal-mode', () => {
    window.requestAnimationFrame(checkScroll);
  });

  window.setInterval(() => {
    if (activeNow()) pendingActiveSeconds += 5;
    if (pendingActiveSeconds >= 15) flushActive();
    checkScroll();
  }, 5000);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') flushActive();
  });
  window.addEventListener('pagehide', flushActive);

  if (likeButton) {
    syncLikeState();
    likeButton.addEventListener('click', async () => {
      if (hasLiked()) return;
      likeButton.disabled = true;
      try {
        const metrics = await request(`/api/analytics/like/${encodeURIComponent(slug)}`, {
          method: 'POST',
          body: '{}'
        });
        if (metrics) {
          rememberLike();
          syncLikeState();
          render(metrics);
          setActionStatus('Danke für dein Feedback.');
        }
      } finally {
        likeButton.disabled = false;
      }
    });
  }

  if (shareButton) {
    shareButton.addEventListener('click', async () => {
      const shareData = {
        title: document.title.replace(/\s*\|\s*Kernel Notes\s*$/, ''),
        url: window.location.href
      };

      try {
        if (navigator.share) {
          await navigator.share(shareData);
          setActionStatus('Artikel geteilt.');
          return;
        }

        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(shareData.url);
          setActionStatus('Link in die Zwischenablage kopiert.');
          return;
        }

        setActionStatus('Teilen wird von diesem Browser nicht unterstützt.');
      } catch (error) {
        if (error?.name !== 'AbortError') {
          setActionStatus('Teilen war gerade nicht möglich.');
        }
      }
    });
  }

  if (tagToggle && extraTags.length) {
    tagToggle.addEventListener('click', () => {
      const expanded = tagToggle.getAttribute('aria-expanded') === 'true';
      extraTags.forEach((tag) => { tag.hidden = expanded; });
      tagToggle.setAttribute('aria-expanded', String(!expanded));
      tagToggle.textContent = expanded ? `+${tagToggle.dataset.hiddenCount}` : 'Weniger';
      tagToggle.setAttribute(
        'aria-label',
        expanded ? `${tagToggle.dataset.hiddenCount} weitere Tags anzeigen` : 'Zusätzliche Tags ausblenden'
      );
    });
  }

  document.querySelectorAll('.article-metric[data-tooltip]').forEach((metric) => {
    metric.addEventListener('click', () => metric.focus());
  });

  event({ type: 'article_view' });
  window.setTimeout(() => {
    // No counters at all beat a row of dashes when analytics is down.
    const metricsBox = document.querySelector('.article-metrics');
    void request(`/api/analytics/article/${encodeURIComponent(slug)}`)
      .catch(() => null)
      .then((metrics) => {
        if (metrics) render(metrics);
        else if (metricsBox) metricsBox.hidden = true;
      });
  }, 150);
  checkScroll();
})();
