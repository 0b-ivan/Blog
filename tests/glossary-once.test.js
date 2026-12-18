const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const request = require('supertest');
const { createApp } = require('../app');

describe('glossary terms in articles', () => {
  it('marks each term once (first use) and never everyday words', async () => {
    const postsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'glossary-once-'));
    fs.writeFileSync(path.join(postsDir, '2026-01-01-glossar-test.md'), [
      '---', 'title: Glossar Test', 'date: 2026-01-01', 'status: publish', '---',
      'Docker hier, Docker da, und noch einmal Docker.', '', 'Der Port 8080 ist offen.'
    ].join('\n'));
    const res = await request(createApp({ postsDir })).get('/posts/2026-01-01-glossar-test');
    expect(res.status).toBe(200);
    expect(res.text.match(/data-glossary-key="Docker"/g)).toHaveLength(1);
    expect(res.text).not.toMatch(/data-glossary-key="Port"/);
  });
});
