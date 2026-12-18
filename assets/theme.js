/*
 * Theme switch: "node" = monochrome NODE terminal (dark), "light" = default.
 * Loaded synchronously in <head> so the attribute is set before first paint (no flash).
 * Explicit choice is stored per device; without one the OS preference is followed live.
 */
(() => {
  const KEY = 'kn-theme';
  const doc = globalThis.document;
  const root = doc.documentElement;
  root.classList.add('js');
  const media = globalThis.matchMedia ? globalThis.matchMedia('(prefers-color-scheme: dark)') : null;

  const stored = () => {
    try {
      const value = globalThis.localStorage.getItem(KEY);
      return value === 'node' || value === 'light' ? value : null;
    } catch {
      return null;
    }
  };
  const resolve = () => stored() || (media && media.matches ? 'node' : 'light');

  const isNode = () => root.dataset.theme === 'node';

  const syncToggle = (button) => {
    const node = isNode();
    // Name the action, not the state: in dark mode the button offers HELL.
    button.textContent = node ? '[ HELL ]' : '[ DUNKEL ]';
    button.setAttribute('aria-label', node ? 'Hellen Modus einschalten' : 'Dunkelmodus einschalten');
    button.title = node ? 'Zum hellen Modus wechseln' : 'Zum Dunkelmodus (NODE) wechseln';
  };

  // Photos have ASCII-art twins (data-ascii-src, see lib/ascii-art.js). In
  // NODE mode the twin is shown; the original stays one click away through
  // medium-zoom (data-zoom-src) and alt text is unchanged.
  const swapImage = (img) => {
    const ascii = img.dataset.asciiSrc;
    if (!ascii) return;
    if (isNode()) {
      if (!img.dataset.lightSrc) img.dataset.lightSrc = img.getAttribute('src') || '';
      if (img.getAttribute('src') !== ascii) {
        img.removeAttribute('onerror');
        img.setAttribute('src', ascii);
      }
      img.dataset.zoomSrc = img.dataset.lightSrc;
    } else if (img.dataset.lightSrc) {
      img.setAttribute('src', img.dataset.lightSrc);
    }
  };
  const swapImages = () => {
    globalThis.document.querySelectorAll('img[data-ascii-src]').forEach(swapImage);
  };

  const apply = (theme) => {
    const changed = root.dataset.theme !== theme;
    root.dataset.theme = theme;
    root.style.colorScheme = theme === 'node' ? 'dark' : 'light';
    globalThis.document.querySelectorAll('[data-theme-toggle]').forEach(syncToggle);
    swapImages();
    globalThis.document.querySelectorAll('img.is-turning').forEach((img) => img.classList.remove('is-turning'));
    if (changed) {
      globalThis.document.dispatchEvent(new globalThis.CustomEvent('kn-themechange', { detail: { theme } }));
    }
  };

  // Canvas graphs (force-graph) cannot be restyled with CSS. They ask this
  // helper for colours and, in NODE mode, draw monochrome shapes instead of
  // coloured dots: type is encoded by shape and fill, never by colour.
  const alphaOf = (color) => {
    const match = /rgba\([^)]*,\s*([\d.]+)\s*\)/i.exec(String(color || ''));
    return match ? Number(match[1]) : 1;
  };
  let labelBoxes = [];
  globalThis.KernelTheme = {
    isNode,
    ink: (lightColor) => (isNode() ? '#fff' : lightColor),
    link: (lightColor) => {
      if (!isNode()) return lightColor;
      const alpha = alphaOf(lightColor);
      if (alpha >= 0.5) return '#fff';
      if (alpha < 0.05) return 'rgba(255,255,255,0.04)';
      return 'rgba(255,255,255,0.3)';
    },
    // Start each frame with the node discs as occupied space, so labels are
    // not drawn across other nodes either.
    resetLabels: (nodes = [], relSize = 0) => {
      labelBoxes = nodes
        .filter((node) => Number.isFinite(node.x) && Number.isFinite(node.y))
        .map((node) => {
          const r = Math.sqrt(Number(node.val) || 1) * relSize;
          return { x: node.x - r, y: node.y - r, width: r * 2, height: r * 2, node };
        });
    },
    // Greedy label placement: skip a label that would overlap one drawn earlier
    // in the same frame (hover/selection still show it via the tooltip).
    claimLabel: (x, y, width, height, force = false, ownerNode = null) => {
      const box = { x, y: y - (height / 2), width, height };
      const overlaps = labelBoxes.some((other) => other.node !== ownerNode && (
        box.x < other.x + other.width && other.x < box.x + box.width
        && box.y < other.y + other.height && other.y < box.y + box.height
      ));
      if (overlaps && !force) return false;
      labelBoxes.push(box);
      return true;
    },
    drawNode: (node, ctx, globalScale, radius, color) => {
      const dim = alphaOf(color) < 0.5;
      const r = Math.max(radius, 2.2);
      ctx.save();
      ctx.lineWidth = 1.4 / globalScale;
      ctx.strokeStyle = '#fff';
      ctx.fillStyle = '#fff';
      if (dim) ctx.setLineDash([2 / globalScale, 2 / globalScale]);
      ctx.beginPath();
      if (node.type === 'current' || node.type === 'category') {
        const side = node.type === 'current' ? r * 2.3 : r * 1.8;
        ctx.rect(node.x - (side / 2), node.y - (side / 2), side, side);
      } else {
        ctx.arc(node.x, node.y, r, 0, 2 * Math.PI);
      }
      // Filled: this article and other articles. Hollow: tags and categories.
      if (!dim && (node.type === 'current' || node.type === 'article')) ctx.fill();
      else {
        ctx.fillStyle = '#000';
        ctx.fill();
      }
      ctx.stroke();
      ctx.restore();
    }
  };

  apply(resolve());

  if (typeof globalThis.MutationObserver === 'function') {
    const observer = new globalThis.MutationObserver((records) => {
      if (!isNode()) return;
      for (const record of records) {
        record.addedNodes.forEach((added) => {
          if (added.nodeType !== 1) return;
          if (added.matches('img[data-ascii-src]')) swapImage(added);
          added.querySelectorAll?.('img[data-ascii-src]').forEach(swapImage);
        });
      }
    });
    observer.observe(root, { childList: true, subtree: true });
  }

  if (media) {
    const onChange = () => {
      if (!stored()) apply(resolve());
    };
    if (media.addEventListener) media.addEventListener('change', onChange);
    else if (media.addListener) media.addListener(onChange);
  }

  // Turntable photos (data-ascii-frames, a vertical strip of views): one slow
  // turn on hover, keyboard focus nearby or tap; never looping, never with
  // reduced motion. The CSS animation lives in theme-node.css.
  const reducedMotion = () => Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const turn = (img) => {
    if (!img || !isNode() || reducedMotion() || img.classList.contains('is-turning')) return;
    const stop = () => img.classList.remove('is-turning');
    img.addEventListener('animationend', stop, { once: true });
    img.addEventListener('animationcancel', stop, { once: true });
    img.classList.add('is-turning');
  };
  const turntableFor = (target) => {
    if (!target?.closest) return null;
    const direct = target.closest('img[data-ascii-frames]');
    if (direct) return direct;
    // Focus on the profile card's link turns the photo next to it.
    let node = target.parentElement;
    for (let depth = 0; node && depth < 3; depth += 1, node = node.parentElement) {
      const img = node.querySelector('img[data-ascii-frames]');
      if (img) return img;
    }
    return null;
  };
  globalThis.document.addEventListener('pointerover', (event) => {
    const img = event.target?.closest?.('img[data-ascii-frames]');
    if (img) turn(img);
  });
  globalThis.document.addEventListener('click', (event) => {
    const img = event.target?.closest?.('img[data-ascii-frames]');
    if (img) turn(img);
  });
  globalThis.document.addEventListener('focusin', (event) => turn(turntableFor(event.target)));

  const mount = () => {
    const header = globalThis.document.querySelector('.site-header');
    if (!header || header.querySelector('[data-theme-toggle]')) return;
    const button = globalThis.document.createElement('button');
    button.type = 'button';
    button.className = 'theme-toggle';
    button.dataset.themeToggle = '';
    syncToggle(button);
    button.addEventListener('click', () => {
      const next = root.dataset.theme === 'node' ? 'light' : 'node';
      try {
        globalThis.localStorage.setItem(KEY, next);
      } catch {
        /* storage blocked: switch for this page only */
      }
      apply(next);
    });
    header.appendChild(button);
  };

  if (globalThis.document.readyState === 'loading') globalThis.document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
