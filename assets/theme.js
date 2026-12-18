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

  const apply = (theme) => {
    root.dataset.theme = theme;
    root.style.colorScheme = theme === 'node' ? 'dark' : 'light';
    globalThis.document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      button.setAttribute('aria-pressed', String(theme === 'node'));
    });
  };

  apply(resolve());

  if (media) {
    const onChange = () => {
      if (!stored()) apply(resolve());
    };
    if (media.addEventListener) media.addEventListener('change', onChange);
    else if (media.addListener) media.addListener(onChange);
  }

  const mount = () => {
    const header = globalThis.document.querySelector('.site-header');
    if (!header || header.querySelector('[data-theme-toggle]')) return;
    const button = globalThis.document.createElement('button');
    button.type = 'button';
    button.className = 'theme-toggle';
    button.dataset.themeToggle = '';
    button.setAttribute('aria-label', 'Dunkelmodus');
    button.setAttribute('aria-pressed', String(root.dataset.theme === 'node'));
    button.textContent = '[ DUNKEL ]';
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
