const app = require('./app');

function injectStagingMarker(html) {
  const source = String(html || '');
  if (!/(?:<!doctype html|<html\b)/i.test(source)) {
    return html;
  }

  let output = source;

  if (!/data-environment=["']staging["']/i.test(output)) {
    output = output.replace(/<html\b([^>]*)>/i, '<html$1 data-environment="staging">');
  }

  if (!/data-staging-style/i.test(output)) {
    output = output.replace(
      '</head>',
      '    <link rel="stylesheet" href="/assets/css/staging.css" data-staging-style />\n  </head>'
    );
  }

  if (!/class=["'][^"']*staging-banner/i.test(output)) {
    output = output.replace(
      /<body\b([^>]*)>/i,
      '<body$1>\n    <div class="staging-banner" role="status" aria-label="Staging environment">STAGING</div>'
    );
  }

  return output;
}

function stagingMarkerTransform(html) {
  return injectStagingMarker(html);
}

function createApp() {
  return app.createApp({ htmlTransforms: [stagingMarkerTransform] });
}

function startServer() {
  return app.startServer({ htmlTransforms: [stagingMarkerTransform], label: 'staging' });
}

if (require.main === module) {
  startServer();
}

module.exports = {
  injectStagingMarker,
  stagingMarkerTransform,
  createApp,
  startServer
};
