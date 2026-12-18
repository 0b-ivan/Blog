// Composition root for the public blog.
//
// One Express app, every route registered exactly once, and one HTML
// pipeline with a visible order. Production runs `node app.js`; staging runs
// `node staging-server.js`, which only switches on the staging marker.
const express = require('express');
const { installHtmlResponder } = require('./lib/html-response');
const core = require('./server');
const content = require('./enhanced-server');
const privacy = require('./privacy-server');
const seo = require('./seo-server');
const { themeTransform } = require('./lib/theme');
const { a11yTransform } = require('./lib/a11y');
const asciiArt = require('./lib/ascii-art');
const { imageDimensionsTransform } = require('./lib/image-dimensions');

const port = process.env.PORT || 8080;

function createApp(options = {}) {
  const app = express();
  app.disable('x-powered-by');

  app.use(privacy.securityHeaders);
  app.use(express.json({ limit: '4kb', type: 'application/json' }));

  // Order matters: hardening first, then SEO head, then the theme layer (its
  // stylesheet must come after every injected component stylesheet), then
  // the environment marker.
  const htmlTransforms = [
    (html) => privacy.hardenHtml(html),
    seo.seoHeadTransform,
    a11yTransform,
    imageDimensionsTransform,
    asciiArt.asciiArtTransform,
    themeTransform,
    ...(options.htmlTransforms || [])
  ];
  installHtmlResponder(app, htmlTransforms);

  seo.registerRoutes(app);
  privacy.registerRoutes(app);
  asciiArt.registerRoutes(app);
  content.registerRoutes(app);
  core.registerRoutes(app, {
    postsDir: options.postsDir,
    decoratePostPage: content.decoratePostPage
  });

  return app;
}

function startServer(options = {}) {
  const label = options.label || 'production';
  return createApp(options).listen(port, () => {
    console.log(`kernel-notes listening on :${port} (${label})`);
  });
}

if (require.main === module) {
  startServer();
}

module.exports = { createApp, startServer };
