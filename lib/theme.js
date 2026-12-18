// NODE dark mode wiring.
//
// Adds the theme bootstrap script as the first element of <head> (it is tiny
// and synchronous, so data-theme is set before the first paint: no flash) and
// the theme stylesheet as the last stylesheet, so its overrides win over every
// component stylesheet injected by earlier transforms.
const THEME_SCRIPT = '/assets/theme.js?v=20261218-13';
const THEME_STYLES = '/assets/css/theme-node.css?v=20261218-11';
// Body and heading webfonts, preloaded so the swap from the fallback font
// happens before the first paint instead of re-laying out the page (CLS).
const FONT_PRELOADS = [
  '/assets/fonts/ibm-plex-sans-latin-400-normal.woff2',
  '/assets/fonts/ibm-plex-mono-latin-400-normal.woff2',
  '/assets/fonts/space-grotesk-latin-700-normal.woff2'
];

// Server-rendered toggle: theme.js only wires it up. Rendering it from JS
// changed the mobile header height after the first paint (CLS ~0.15 per page).
// The label is the light-mode one; theme.js corrects it for NODE on load.
const THEME_TOGGLE = '<button type="button" class="theme-toggle" data-theme-toggle aria-label="Dunkel: Dunkelmodus einschalten" title="Zum Dunkelmodus (NODE) wechseln">[ DUNKEL ]</button>';

function withThemeToggle(html) {
  const start = html.search(/<header\b[^>]*class="[^"]*\bsite-header\b/i);
  if (start === -1) return html;
  const end = html.indexOf('</header>', start);
  if (end === -1) return html;
  return `${html.slice(0, end)}  ${THEME_TOGGLE}\n    ${html.slice(end)}`;
}

function injectTheme(html) {
  let output = String(html || '');
  if (!/<head\b[^>]*>/i.test(output) || !/<\/head>/i.test(output)) {
    return output;
  }
  if (!output.includes('/assets/theme.js')) {
    output = output.replace(/<head\b[^>]*>/i, (head) => `${head}\n    <script src="${THEME_SCRIPT}"></script>`);
  }
  if (!output.includes('rel="preload" href="/assets/fonts/')) {
    const preloads = FONT_PRELOADS
      .map((href) => `<link rel="preload" href="${href}" as="font" type="font/woff2" crossorigin />`)
      .join('\n    ');
    output = output.replace(/(<script src="\/assets\/theme\.js[^"]*"><\/script>)/i, `$1\n    ${preloads}`);
  }
  if (!output.includes('data-theme-toggle')) {
    output = withThemeToggle(output);
  }
  if (!output.includes('/assets/css/theme-node.css')) {
    output = output.replace('</head>', `    <link rel="stylesheet" href="${THEME_STYLES}" />\n  </head>`);
  }
  return output;
}

function themeTransform(html) {
  return injectTheme(html);
}

module.exports = { injectTheme, themeTransform, THEME_SCRIPT, THEME_STYLES, FONT_PRELOADS };
