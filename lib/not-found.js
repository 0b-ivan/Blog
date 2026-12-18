// Styled 404 page. Unknown URLs used to get the start page with HTTP 200
// (soft 404, bad for SEO and confusing for readers); unknown posts got a
// bare "Post not found" text. Both now get this page with status 404.
const { escapeHtml } = require('./escape-html');

function renderNotFoundPage(requestPath = '') {
  const shownPath = escapeHtml(String(requestPath || '').slice(0, 200));
  return `<!doctype html>
<html lang="de">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Seite nicht gefunden | Kernel Notes</title>
    <meta name="robots" content="noindex" />
    <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="/assets/css/styles.css" />
    <link rel="stylesheet" href="/assets/css/typewriter.css" data-kernel-typewriter />
  </head>
  <body>
    <div class="bg-grid" aria-hidden="true"></div>
    <div class="bg-radial bg-radial-1" aria-hidden="true"></div>
    <div class="bg-radial bg-radial-2" aria-hidden="true"></div>

    <header class="site-header">
      <a class="logo" href="/" aria-label="Kernel Notes – Startseite">Kernel Notes</a>
      <nav class="main-nav" aria-label="Hauptnavigation">
        <a href="/#posts">Artikel</a>
        <a href="/#topics">Themen</a>
        <a href="/snippets/">Snippets</a>
        <a href="/glossary">Glossar</a>
        <a href="/knowledge">Wissensnetz</a>
        <a href="/archive">Archiv</a>
      </nav>
    </header>

    <main class="legal-main not-found" id="main">
      <article class="legal-card">
        <p class="eyebrow">Fehler 404</p>
        <h1>Seite nicht gefunden</h1>
        <p>Unter <code>${shownPath || '/'}</code> gibt es nichts. Der Link ist veraltet, vertippt oder der Artikel wurde archiviert.</p>
        <p class="hero-actions">
          <a class="btn btn-primary" href="/#posts">Zu den Artikeln</a>
          <a class="btn btn-ghost" href="/archive">Archiv durchsuchen</a>
        </p>
        <p>Oder direkt suchen: Taste <kbd>/</kbd> drücken.</p>
      </article>
    </main>
  </body>
</html>`;
}

function sendNotFound(req, res) {
  const html = renderNotFoundPage(req.path);
  res.status(404);
  if (typeof res.html === 'function') {
    return res.html(html);
  }
  return res.type('html').send(html);
}

module.exports = { renderNotFoundPage, sendNotFound };
