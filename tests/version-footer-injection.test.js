const { decoratePostHtml } = require('../enhanced-server');

const manifest = { currentVersion: 2, status: 'published' };
const page = (inner) => `<html><head></head><body><main><article class="terminal-post"><div class="terminal-content"><p>x</p></div>${inner}</article></main></body></html>`;

describe('version footer injection', () => {
  it('goes before related posts when present', () => {
    const html = decoratePostHtml(page('<section class="related-posts"></section><nav class="post-pager"></nav>'), 'demo', manifest);
    expect(html.indexOf('post-version-footer')).toBeLessThan(html.indexOf('related-posts'));
  });

  it('goes before the pager when there are no related posts', () => {
    const html = decoratePostHtml(page('<nav class="post-pager"></nav>'), 'demo', manifest);
    expect(html.indexOf('post-version-footer')).toBeLessThan(html.indexOf('post-pager'));
  });

  it('still lands inside the article on historical snapshots without pager', () => {
    const html = decoratePostHtml(page(''), 'demo', manifest, { viewingVersion: 1, historical: true });
    expect(html).toContain('class="post-version-footer"');
    expect(html.indexOf('post-version-footer')).toBeLessThan(html.indexOf('</article>'));
    expect(html).toContain('Aktuelle Version v2');
  });
});
