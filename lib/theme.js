// NODE dark mode wiring.
//
// Adds the theme bootstrap script as the first element of <head> (it is tiny
// and synchronous, so data-theme is set before the first paint: no flash) and
// the theme stylesheet as the last stylesheet, so its overrides win over every
// component stylesheet injected by earlier transforms.
const THEME_SCRIPT = '/assets/theme.js?v=20261218-10';
const THEME_STYLES = '/assets/css/theme-node.css?v=20261218-10';

function injectTheme(html) {
  let output = String(html || '');
  if (!/<head\b[^>]*>/i.test(output) || !/<\/head>/i.test(output)) {
    return output;
  }
  if (!output.includes('/assets/theme.js')) {
    output = output.replace(/<head\b[^>]*>/i, (head) => `${head}\n    <script src="${THEME_SCRIPT}"></script>`);
  }
  if (!output.includes('/assets/css/theme-node.css')) {
    output = output.replace('</head>', `    <link rel="stylesheet" href="${THEME_STYLES}" />\n  </head>`);
  }
  return output;
}

function themeTransform(html) {
  return injectTheme(html);
}

module.exports = { injectTheme, themeTransform, THEME_SCRIPT, THEME_STYLES };
