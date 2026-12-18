const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const request = require('supertest');
const { createApp } = require('../app');
const { renderRelatedPosts } = require('../server');

describe('article text details', () => {
  it('wraps emoji in running text for the monochrome dark mode, never inside code', async () => {
    const postsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emoji-'));
    fs.writeFileSync(path.join(postsDir, '2026-01-01-emoji-test.md'), [
      '---', 'title: Emoji Test', 'date: 2026-01-01', 'status: publish', '---',
      'Läuft 🚀 und 👍🏽 sowie 👨‍💻.', '', '`echo 🚀`'
    ].join('\n'));
    const res = await request(createApp({ postsDir })).get('/posts/2026-01-01-emoji-test');
    expect(res.status).toBe(200);
    expect(res.text).toContain('<span class="emoji">🚀</span>');
    expect(res.text).toContain('<span class="emoji">👍🏽</span>');
    expect(res.text).toContain('<span class="emoji">👨‍💻</span>');
    expect(res.text).toContain('<code>echo 🚀</code>');
  });

  it('formats related post dates as DD.MM.YYYY even when front matter yields a Date', () => {
    const html = renderRelatedPosts([{ slug: 'x', title: 'X', category: 'IT', date: new Date('2026-10-15T00:00:00Z') }]);
    expect(html).toContain('15.10.2026');
    expect(html).not.toMatch(/GMT/);
  });
});
