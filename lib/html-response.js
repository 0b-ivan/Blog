// Single, explicit HTML response path.
//
// Route handlers call `res.html(markup)`. The transforms registered by the
// composition root (hardening, SEO head, staging marker, ...) run here in a
// fixed, visible order. Nothing patches `res.send`.
function installHtmlResponder(app, transforms = []) {
  app.use((req, res, next) => {
    res.html = (markup) => {
      let output = String(markup);
      for (const transform of transforms) {
        output = transform(output, req, res);
      }
      return res.type('html').send(output);
    };
    next();
  });
}

module.exports = { installHtmlResponder };
