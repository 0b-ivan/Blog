(() => {
  const terminal = globalThis.document.querySelector('.terminal-post--article.terminal-post--has-cover');
  const hero = terminal?.querySelector('[data-article-hero]');
  if (!terminal || !hero) return;

  const mobileMedia = globalThis.matchMedia('(max-width: 620px)');
  const reducedMotionMedia = globalThis.matchMedia('(prefers-reduced-motion: reduce)');

  let frame = 0;
  let startY = 0;
  let travel = 1;

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function setMotion(progress) {
    const y = 18 * progress;
    const scale = 1.022 + (0.038 * progress);
    const tilt = 0.55 * progress;
    const blur = 0.25 + (1.1 * progress);
    const brightness = 0.97 - (0.12 * progress);

    terminal.style.setProperty('--article-cover-motion-y', `${y.toFixed(2)}px`);
    terminal.style.setProperty('--article-cover-motion-scale', scale.toFixed(4));
    terminal.style.setProperty('--article-cover-motion-tilt', `${tilt.toFixed(3)}deg`);
    terminal.style.setProperty('--article-cover-motion-blur', `${blur.toFixed(2)}px`);
    terminal.style.setProperty('--article-cover-motion-brightness', brightness.toFixed(3));
  }

  function resetMotion() {
    terminal.style.removeProperty('--article-cover-motion-y');
    terminal.style.removeProperty('--article-cover-motion-scale');
    terminal.style.removeProperty('--article-cover-motion-tilt');
    terminal.style.removeProperty('--article-cover-motion-blur');
    terminal.style.removeProperty('--article-cover-motion-brightness');
  }

  function measureHero() {
    terminal.style.setProperty('--article-hero-height', `${Math.ceil(hero.offsetHeight)}px`);
  }

  function measure() {
    measureHero();
    const terminalTop = terminal.getBoundingClientRect().top + globalThis.scrollY;
    const viewportLead = globalThis.innerHeight * 0.42;

    startY = Math.max(0, terminalTop - viewportLead);
    travel = Math.max(hero.offsetHeight * 1.15, 360);
  }

  function update() {
    frame = 0;

    if (!mobileMedia.matches || reducedMotionMedia.matches) {
      resetMotion();
      return;
    }

    const progress = clamp((globalThis.scrollY - startY) / travel, 0, 1);
    setMotion(progress);
  }

  function requestUpdate() {
    if (frame) return;
    frame = globalThis.requestAnimationFrame(update);
  }

  function refresh() {
    measure();
    requestUpdate();
  }

  mobileMedia.addEventListener?.('change', refresh);
  reducedMotionMedia.addEventListener?.('change', refresh);
  globalThis.addEventListener('resize', refresh, { passive: true });
  globalThis.addEventListener('scroll', requestUpdate, { passive: true });

  if (typeof globalThis.ResizeObserver === 'function') {
    new globalThis.ResizeObserver(measureHero).observe(hero);
  }

  measure();
  update();
})();
