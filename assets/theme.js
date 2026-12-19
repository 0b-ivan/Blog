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
    // The accessible name must start with the visible word (WCAG 2.5.3, voice control).
    button.setAttribute('aria-label', node ? 'Hell: hellen Modus einschalten' : 'Dunkel: Dunkelmodus einschalten');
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
      // Dots stay hard (pixelated) only while upscaled; grayscale renders of
      // screenshots are at least display size and must be scaled smoothly.
      if (!img.dataset.asciiSized) {
        img.dataset.asciiSized = '1';
        img.addEventListener('load', () => {
          img.style.imageRendering = img.naturalWidth >= img.clientWidth && img.naturalWidth > 600 ? 'auto' : '';
        });
      }
    } else if (img.dataset.lightSrc) {
      img.setAttribute('src', img.dataset.lightSrc);
    }
  };
  const swapImages = () => {
    globalThis.document.querySelectorAll('img[data-ascii-src]').forEach(swapImage);
  };

  // SVG diagrams drawn on white would be glaring panels in NODE mode. Their
  // mean luminance is measured once (same-origin, 32px canvas) and light ones
  // get data-svg-tone="light", which theme-node.css inverts to white on black.
  const measureSvg = (img) => {
    if (img.dataset.svgTone) return;
    try {
      const size = 32;
      const canvas = globalThis.document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, size, size);
      const { data } = ctx.getImageData(0, 0, size, size);
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) {
        sum += (data[i + 3] / 255) * ((0.2126 * data[i]) + (0.7152 * data[i + 1]) + (0.0722 * data[i + 2])) / 255;
      }
      img.dataset.svgTone = sum / (size * size) > 0.5 ? 'light' : 'dark';
    } catch {
      img.dataset.svgTone = 'dark';
    }
  };
  const toneSvgs = () => {
    globalThis.document.querySelectorAll('.terminal-content img[src$=".svg"]:not([data-svg-tone])').forEach((img) => {
      if (img.complete && img.naturalWidth) measureSvg(img);
      else img.addEventListener('load', () => measureSvg(img), { once: true });
    });
  };

  const apply = (theme) => {
    const changed = root.dataset.theme !== theme;
    root.dataset.theme = theme;
    root.style.colorScheme = theme === 'node' ? 'dark' : 'light';
    globalThis.document.querySelectorAll('[data-theme-toggle]').forEach(syncToggle);
    swapImages();
    if (theme === 'node') toneSvgs();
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
          // medium-zoom clones the opened image into <body> for its sharp
          // original (data-zoom-src). It must stay the coloured original, so
          // it loses the twin marker instead of being swapped back to dots.
          if (added.matches('img[data-ascii-src]') && added.parentNode === globalThis.document.body) {
            added.removeAttribute('data-ascii-src');
            added.style.imageRendering = '';
            return;
          }
          if (added.matches('img[data-ascii-src]')) swapImage(added);
          added.querySelectorAll?.('img[data-ascii-src]').forEach(swapImage);
        });
      }
      toneSvgs();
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

  const mount = () => {
    const header = globalThis.document.querySelector('.site-header');
    if (!header) return;
    // The server renders the button (lib/theme.js) so the header has its final
    // height at first paint; inserting it here shifted the mobile layout (CLS).
    let button = header.querySelector('[data-theme-toggle]');
    if (button?.dataset.themeToggleReady) return;
    const rendered = Boolean(button);
    if (!button) {
      button = globalThis.document.createElement('button');
      button.type = 'button';
      button.className = 'theme-toggle';
      button.dataset.themeToggle = '';
    }
    button.dataset.themeToggleReady = 'true';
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
    if (!rendered) header.appendChild(button);
  };

  const ready = () => {
    mount();
    if (isNode()) toneSvgs();
  };
  if (globalThis.document.readyState === 'loading') globalThis.document.addEventListener('DOMContentLoaded', ready);
  else ready();
})();
