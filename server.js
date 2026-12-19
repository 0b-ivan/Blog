const { resolveSnippets, installSnippetRenderer } = require('./lib/snippets');
const { installHtmlResponder } = require('./lib/html-response');
const { buildInfoHandler, readBuildInfo } = require('./lib/build-info');
const { fingerprintHandler } = require('./lib/content-fingerprint');
const express = require('express');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('path');
const matter = require('gray-matter');
const MarkdownIt = require('markdown-it');
const hljs = require('highlight.js/lib/common');
const mdFootnote = require('markdown-it-footnote');
const mdContainer = require('markdown-it-container');
const mdAbbr = require('markdown-it-abbr');
const {
  canonicalGlossaryKey,
  glossarySlug,
  renderGlossaryPage,
  withGlossaryDefinitions
} = require('./lib/glossary');
const { countWords, calculateReadingTime } = require('./lib/reading-time');
const { articleCoverStyle } = require('./lib/post-cover');
const { installArticleImageSizing } = require('./lib/article-image-sizing');
const { sendNotFound } = require('./lib/not-found');

const root = __dirname;
// Nur diese Pfade aus dem Projektverzeichnis ausliefern, damit Quellcode,
// Konfiguration und Markdown-Quellen nie versehentlich öffentlich werden.
const PUBLIC_ROOT_FILES = new Set(['/script.js', '/styles.css', '/image-viewer.css', '/build-info.json', '/posts/_sources.json']);

function isPublicRootPath(requestPath) {
  if (requestPath === '/' || PUBLIC_ROOT_FILES.has(requestPath)) return true;
  if (requestPath === '/snippets' || requestPath.startsWith('/snippets/')) return true;
  return /^\/[a-z0-9-]+(?:\.html)?$/.test(requestPath);
}
const DEFAULT_SITE_URL = 'https://blog.obivan.org';
const DEFAULT_POSTS_CACHE_TTL_MS = 5000;
const MAX_VISIBLE_TAGS = 10;
const postsCache = new Map();

function getPostsDir(explicitPostsDir) {
  return explicitPostsDir || process.env.POSTS_DIR || path.join(root, 'posts');
}

function getSiteUrl(explicitSiteUrl) {
  const configured = String(explicitSiteUrl || process.env.SITE_URL || DEFAULT_SITE_URL).trim();
  const normalized = configured.replace(/\/+$/, '');
  return normalized || DEFAULT_SITE_URL;
}

function slugify(fileName) {
  return fileName.replace(/\.md$/i, '');
}

function inferDateFromSlug(slug) {
  const match = String(slug || '').match(/^(\d{4}-\d{2}-\d{2})-/);
  return match ? match[1] : '';
}

function excerptFromBody(content) {
  const plain = content.replace(/[#>*_`()[\]-]/g, ' ').replace(/\s+/g, ' ').trim();
  return plain.slice(0, 180) + (plain.length > 180 ? '...' : '');
}

function parseDate(value) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

function formatPostDate(value) {
  const raw = String(value || '').trim();
  const timestamp = parseDate(value);
  if (!timestamp) return raw;

  return new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(new Date(timestamp));
}

function normalizeTags(value) {
  if (Array.isArray(value)) {
    return value.map((tag) => String(tag).trim()).filter(Boolean);
  }

  if (typeof value === 'string') {
    return value
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);
  }

  return [];
}


function coverSourceId(post) {
  const slug = slugFromWikiName(post && post.slug);
  return slug ? `cover-${slug}` : '';
}

function coverAuthorFromCredit(value) {
  return String(value || '')
    .trim()
    .replace(/^by\s+/i, '')
    .replace(/\s+via\s+Pixabay$/i, '')
    .trim();
}

function coverSourceRecord(post) {
  const sourceUrl = String((post && (post.coverSourceUrl || post.coverCreditUrl)) || '').trim();
  const credit = String((post && post.coverCredit) || '').trim();
  const license = String((post && post.coverLicense) || '').trim();
  const licenseUrl = String((post && post.coverLicenseUrl) || '').trim();
  const author = coverAuthorFromCredit(credit);

  if (!sourceUrl && !credit && !license) {
    return null;
  }

  return {
    title: `Coverbild: ${String((post && (post.title || post.slug)) || 'Kernel Notes')}`,
    publisher: 'Pixabay',
    url: sourceUrl || licenseUrl || 'https://pixabay.com/',
    author,
    credit,
    license,
    license_url: licenseUrl
  };
}

function appendCoverSourceReference(html, post) {
  const record = coverSourceRecord(post);
  const sourceId = coverSourceId(post);
  if (!record || !sourceId) return String(html || '');

  const label = record.author
    ? `Coverbild: ${record.author} via Pixabay`
    : 'Coverbild: Pixabay';
  const item = `<li class="cover-source-reference"><a href="/sources.html#${sourceId}">${escapeXml(label)}</a></li>`;
  const sourceHtml = String(html || '');
  const headingMatch = /<h2[^>]*>Quellen<\/h2>/i.exec(sourceHtml);

  if (!headingMatch) {
    return `${sourceHtml}\n<h2>Quellen</h2>\n<ul>\n${item}\n</ul>\n`;
  }

  const sectionStart = headingMatch.index + headingMatch[0].length;
  const nextHeading = sourceHtml.slice(sectionStart).search(/<h2[^>]*>/i);
  const sectionEnd = nextHeading >= 0 ? sectionStart + nextHeading : sourceHtml.length;
  const section = sourceHtml.slice(sectionStart, sectionEnd);
  const listEnd = section.indexOf('</ul>');

  if (listEnd < 0) {
    return `${sourceHtml.slice(0, sectionEnd)}\n<ul>\n${item}\n</ul>\n${sourceHtml.slice(sectionEnd)}`;
  }

  const insertAt = sectionStart + listEnd;
  return `${sourceHtml.slice(0, insertAt)}${item}\n${sourceHtml.slice(insertAt)}`;
}

function mergeCoverSources(catalog, posts) {
  const merged = { ...(catalog || {}) };

  for (const post of posts || []) {
    const id = coverSourceId(post);
    const record = coverSourceRecord(post);
    if (id && record) merged[id] = record;
  }

  return merged;
}

async function readSourceCatalog(explicitPostsDir) {
  const configuredPostsDir = path.resolve(getPostsDir(explicitPostsDir));
  const candidates = [
    path.join(configuredPostsDir, '_sources.json'),
    path.join(root, 'posts', '_sources.json')
  ];

  for (const candidate of [...new Set(candidates)]) {
    try {
      return JSON.parse(await fs.readFile(candidate, 'utf8'));
    } catch (error) {
      if (!error || error.code !== 'ENOENT') throw error;
    }
  }

  return {};
}

function slugFromWikiName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\u00e4/g, 'ae')
    .replace(/\u00f6/g, 'oe')
    .replace(/\u00fc/g, 'ue')
    .replace(/\u00df/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function resolveWikiTargetSlug(target, activeSlugs = []) {
  const normalized = slugFromWikiName(target);
  if (!normalized) {
    return '';
  }

  const exact = activeSlugs.find((slug) => slugFromWikiName(slug) === normalized);
  if (exact) {
    return exact;
  }

  return activeSlugs.find((slug) => slugFromWikiName(slug).endsWith(`-${normalized}`)) || '';
}

function parseMetadataLine(line) {
  const match = String(line || '').match(/^([a-zA-Z_][a-zA-Z0-9_]*):\s*(.*)$/);
  if (!match) {
    return null;
  }

  return {
    key: match[1],
    value: match[2].trim()
  };
}

function recoverMetadata(raw, parsed) {
  const fallbackData = {};
  const knownKeys = new Set(['id', 'version', 'title', 'date', 'published_at', 'created_at', 'updated_at', 'author', 'reviewed_by', 'category', 'excerpt', 'tags', 'series', 'cover_query', 'cover_subject', 'cover_avoid', 'cover_intent', 'cover_provider', 'cover_provider_id', 'cover_title', 'cover_subtitle', 'cover_image', 'cover_alt', 'cover_focus', 'cover_score', 'cover_credit', 'cover_credit_url', 'cover_source_url', 'cover_license', 'cover_license_url']);

  const hasParsedData = parsed && parsed.data && Object.keys(parsed.data).length > 0;
  if (hasParsedData) {
    return {
      data: parsed.data,
      content: parsed.content
    };
  }

  const text = String(raw || '');
  const lines = text.split(/\r?\n/);

  // Fallback 1: recover YAML block delimited by --- ... --- when gray-matter returns empty data.
  if (lines[0] === '---') {
    const closingIdx = lines.findIndex((line, idx) => idx > 0 && line === '---');
    if (closingIdx > 0) {
      for (const line of lines.slice(1, closingIdx)) {
        const parsedLine = parseMetadataLine(line);
        if (!parsedLine || !knownKeys.has(parsedLine.key)) {
          continue;
        }
        fallbackData[parsedLine.key] = parsedLine.value;
      }

      if (Object.keys(fallbackData).length > 0) {
        return {
          data: fallbackData,
          content: lines.slice(closingIdx + 1).join('\n').replace(/^\n+/, '')
        };
      }
    }
  }

  // Fallback 2: recover plain key/value metadata header at the top, followed by a blank line.
  let cursor = 0;
  while (cursor < lines.length) {
    const line = lines[cursor];
    if (!line.trim()) {
      break;
    }

    const parsedLine = parseMetadataLine(line);
    if (!parsedLine || !knownKeys.has(parsedLine.key)) {
      break;
    }

    fallbackData[parsedLine.key] = parsedLine.value;
    cursor += 1;
  }

  if (Object.keys(fallbackData).length > 0 && cursor < lines.length && !lines[cursor].trim()) {
    return {
      data: fallbackData,
      content: lines.slice(cursor + 1).join('\n')
    };
  }

  return {
    data: {},
    content: parsed.content || text
  };
}

const md = new MarkdownIt({
  html: false,
  linkify: true,
  typographer: true,
  highlight(code, language) {
    if (language && hljs.getLanguage(language)) {
      return hljs.highlight(code, { language }).value;
    }

    return md.utils.escapeHtml(code);
  }
});

installSnippetRenderer(md);
installArticleImageSizing(md);
md.use(mdFootnote);

// Emoji in running text: wrapped so the NODE dark mode can render them
// monochrome (colour glyphs ignore `color`). Text tokens only, never code.
const EMOJI_PATTERN = /(?:\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*|\p{Regional_Indicator}{2})/gu;
const defaultTextRule = md.renderer.rules.text
  || ((tokens, idx) => md.utils.escapeHtml(tokens[idx].content));
md.renderer.rules.text = (tokens, idx, options, env, self) => (
  defaultTextRule(tokens, idx, options, env, self).replace(EMOJI_PATTERN, (emoji) => `<span class="emoji">${emoji}</span>`)
);
md.use(mdAbbr);

const defaultAbbrOpenRule = md.renderer.rules.abbr_open
  || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
// Everyday words that happen to be glossary aliases: never underline them.
const GLOSSARY_STOPWORDS = new Set(['port', 'ports', 'unit', 'units', 'image', 'images', 'age']);
const defaultAbbrCloseRule = md.renderer.rules.abbr_close
  || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));

md.renderer.rules.abbr_open = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const label = tokens[idx + 1]?.content || '';
  const key = canonicalGlossaryKey(label);

  // Mark a glossary term once per article (first use), like a footnote:
  // underlining every repeat turned whole paragraphs into link noise.
  if (key && env && typeof env === 'object') {
    env.glossarySeen = env.glossarySeen || new Set();
    const skip = GLOSSARY_STOPWORDS.has(label.trim().toLowerCase()) || env.glossarySeen.has(key);
    env.glossarySeen.add(key);
    if (skip) {
      const close = tokens.slice(idx + 1).find((candidate) => candidate.type === 'abbr_close');
      if (close) close.meta = { ...(close.meta || {}), glossarySkip: true };
      return '';
    }
  }

  if (key) {
    token.attrJoin('class', 'glossary-term');
    token.attrSet('data-glossary-key', key);
    token.attrSet('data-glossary-slug', glossarySlug(key));
  }

  return defaultAbbrOpenRule(tokens, idx, options, env, self);
};

md.renderer.rules.abbr_close = (tokens, idx, options, env, self) => (
  tokens[idx].meta?.glossarySkip ? '' : defaultAbbrCloseRule(tokens, idx, options, env, self)
);

function transformWikiLinks(content, activeSlugs = []) {
  return content.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_match, target, label) => {
    const cleanTarget = String(target || '').trim();
    const cleanLabel = String(label || cleanTarget).trim();
    const resolvedSlug = resolveWikiTargetSlug(cleanTarget, activeSlugs);

    if (!resolvedSlug) {
      return cleanLabel;
    }

    return `[${cleanLabel}](/posts/${slugFromWikiName(cleanTarget)})`;
  });
}

['note', 'tip', 'warning'].forEach((type) => {
  md.use(mdContainer, type, {
    render(tokens, idx) {
      const token = tokens[idx];
      const titleText = token.info.trim().slice(type.length).trim();
      const title = titleText || type.charAt(0).toUpperCase() + type.slice(1);

      if (token.nesting === 1) {
        return `<div class="admonition admonition-${type}"><p class="admonition-title">${md.utils.escapeHtml(title)}</p>\n`;
      }

      return '</div>\n';
    }
  });
});

const defaultFenceRule = md.renderer.rules.fence || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
md.renderer.rules.fence = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const info = (token.info || '').trim();

  if (info === 'mermaid') {
    return `<pre class="mermaid">${md.utils.escapeHtml(token.content)}</pre>`;
  }

  return defaultFenceRule(tokens, idx, options, env, self);
};

function getPostsCacheTtlMs() {
  const configured = Number.parseInt(
    String(process.env.POSTS_CACHE_TTL_MS ?? DEFAULT_POSTS_CACHE_TTL_MS),
    10
  );

  if (!Number.isFinite(configured) || configured < 0) {
    return DEFAULT_POSTS_CACHE_TTL_MS;
  }

  return configured;
}

async function loadPosts(postsDir) {
  let entries;
  try {
    entries = await fs.readdir(postsDir, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }

  const files = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.md'));
  const legacy = JSON.parse(await fs.readFile(path.join(root, 'snippets/manifest.json'), 'utf8'));
  const activeSlugs = files.map((file) => slugify(file.name));

  const posts = await Promise.all(
    files.map(async (file) => {
      const fullPath = path.join(postsDir, file.name);
      const raw = await fs.readFile(fullPath, 'utf-8');
      const parsed = matter(raw);
      const recovered = recoverMetadata(raw, parsed);
      const slug = slugify(file.name);
      const title = recovered.data.title || slug;
      const inferredDate = inferDateFromSlug(slug);
      const date = recovered.data.date || recovered.data.created_at || inferredDate || '1970-01-01';
      const publishedAt = recovered.data.published_at || recovered.data.created_at || date;
      const updatedAt = recovered.data.updated_at || publishedAt || date;
      const frontmatterAuthor = String(recovered.data.author || '').trim();
      const author = frontmatterAuthor || 'obivan';
      const version = recovered.data.version || 1;
      const category = recovered.data.category || 'IT';
      const tags = normalizeTags(recovered.data.tags);
      const excerpt = recovered.data.excerpt || excerptFromBody(recovered.content);
      const coverTitle = String(recovered.data.cover_title || '').trim();
      const coverSubtitle = String(recovered.data.cover_subtitle || '').trim();
      const coverImage = String(recovered.data.cover_image || '').trim();
      const coverFocus = String(recovered.data.cover_focus || 'center').trim();
      const coverCredit = String(recovered.data.cover_credit || '').trim();
      const coverCreditUrl = String(recovered.data.cover_credit_url || '').trim();
      const coverSourceUrl = String(recovered.data.cover_source_url || '').trim();
      const coverLicense = String(recovered.data.cover_license || '').trim();
      const coverLicenseUrl = String(recovered.data.cover_license_url || '').trim();
      const wordCount = countWords(recovered.content);
      const readingTime = calculateReadingTime(recovered.content);
      const markdownContent = withGlossaryDefinitions(transformWikiLinks(recovered.content, activeSlugs));

      const snippets = resolveSnippets({ slug, title, data: recovered.data, markdown: recovered.content, legacy });
      const renderedHtml = appendCoverSourceReference(
        md.render(markdownContent, { snippets }),
        {
          slug,
          title,
          coverCredit,
          coverCreditUrl,
          coverSourceUrl,
          coverLicense,
          coverLicenseUrl
        }
      );
      return {
        snippets,
        slug,
        title,
        date,
        publishedAt,
        updatedAt,
        author,
        frontmatterAuthor,
        version,
        category,
        tags,
        excerpt,
        coverTitle,
        coverSubtitle,
        coverImage,
        coverFocus,
        coverCredit,
        coverCreditUrl,
        coverSourceUrl,
        coverLicense,
        coverLicenseUrl,
        wordCount,
        readingTime,
        html: renderedHtml
      };
    })
  );

  posts.sort((a, b) => {
    const publishedDelta = parseDate(b.publishedAt) - parseDate(a.publishedAt);
    if (publishedDelta !== 0) {
      return publishedDelta;
    }

    return parseDate(b.date) - parseDate(a.date);
  });
  return posts;
}

async function postsSignature(postsDir) {
  let entries;
  try {
    entries = await fs.readdir(postsDir, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return 'missing';
    }
    throw error;
  }

  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => entry.name)
    .sort();
  const stats = await Promise.all(files.map(async (name) => {
    const stat = await fs.stat(path.join(postsDir, name));
    return `${name}:${stat.size}:${stat.mtimeMs}`;
  }));
  return stats.join('|');
}

// Posts are parsed and rendered once and kept in memory. After the
// revalidation interval (POSTS_CACHE_TTL_MS) only a cheap stat-based
// signature of the directory is compared; markdown is re-rendered solely
// when a file was added, removed or changed. This keeps live content syncs
// (Hetzner volumes) working without re-parsing every post on every request.
async function readPosts(explicitPostsDir) {
  const postsDir = path.resolve(getPostsDir(explicitPostsDir));
  const ttlMs = getPostsCacheTtlMs();
  const cached = postsCache.get(postsDir);

  if (ttlMs > 0 && cached?.posts && cached.revalidateAt > Date.now()) {
    return cached.posts;
  }

  if (cached?.loading) {
    return cached.loading;
  }

  const loading = (async () => {
    const signature = ttlMs > 0 ? await postsSignature(postsDir) : null;
    if (ttlMs > 0 && cached?.posts && cached.signature === signature) {
      postsCache.set(postsDir, { ...cached, revalidateAt: Date.now() + ttlMs, loading: null });
      return cached.posts;
    }

    const posts = await loadPosts(postsDir);
    if (ttlMs > 0) {
      postsCache.set(postsDir, { posts, signature, revalidateAt: Date.now() + ttlMs, loading: null });
    } else {
      postsCache.delete(postsDir);
    }
    return posts;
  })().catch((error) => {
    postsCache.delete(postsDir);
    throw error;
  });

  postsCache.set(postsDir, {
    posts: cached?.posts || null,
    signature: cached?.signature || null,
    revalidateAt: 0,
    loading
  });

  return loading;
}

function escapeXml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeCdata(value) {
  return String(value || '').replace(/]]>/g, ']]]]><![CDATA[>');
}

function absolutizeHtml(html, explicitSiteUrl) {
  const siteUrl = getSiteUrl(explicitSiteUrl);
  return String(html || '')
    .replace(/\b(href|src)="\/(?!\/)([^"]*)"/g, (_match, attribute, value) => `${attribute}="${siteUrl}/${value}"`)
    .replace(/\b(href|src)='\/(?!\/)([^']*)'/g, (_match, attribute, value) => `${attribute}='${siteUrl}/${value}'`);
}

function rssDate(value) {
  const timestamp = parseDate(value);
  return timestamp ? new Date(timestamp).toUTCString() : '';
}

function generateRssFeed(posts, explicitSiteUrl) {
  const siteUrl = getSiteUrl(explicitSiteUrl);
  const feedUrl = `${siteUrl}/rss.xml`;
  const latestDate = posts.map((post) => rssDate(post.date)).find(Boolean);
  const items = posts
    .slice(0, 20)
    .map((post) => {
      const postUrl = `${siteUrl}/posts/${post.slug}`;
      const categories = [...new Set([post.category, ...normalizeTags(post.tags)].filter(Boolean))]
        .map((category) => `      <category>${escapeXml(category)}</category>`)
        .join('\n');
      const pubDate = rssDate(post.date);
      const fullHtml = absolutizeHtml(post.html, siteUrl);

      return `    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${escapeXml(postUrl)}</link>
      <guid isPermaLink="true">${escapeXml(postUrl)}</guid>
${pubDate ? `      <pubDate>${pubDate}</pubDate>\n` : ''}      <description>${escapeXml(post.excerpt)}</description>
${categories ? `${categories}\n` : ''}      <content:encoded><![CDATA[${escapeCdata(fullHtml)}]]></content:encoded>
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Kernel Notes</title>
    <link>${escapeXml(`${siteUrl}/`)}</link>
    <description>IT-Blog über Cloud, Linux, Security und Automation</description>
    <language>de-de</language>
    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />
${latestDate ? `    <lastBuildDate>${latestDate}</lastBuildDate>\n` : ''}${items ? `${items}\n` : ''}  </channel>
</rss>`;
}

function resolvePostBySlug(posts, requestedSlug) {
  const normalized = slugFromWikiName(requestedSlug || '');
  if (!normalized) {
    return null;
  }

  const exact = posts.find((item) => slugFromWikiName(item.slug) === normalized);
  if (exact) {
    return exact;
  }

  return posts.find((item) => slugFromWikiName(item.slug).endsWith(`-${normalized}`)) || null;
}

const RELATED_TITLE_STOP_WORDS = new Set([
  'aber', 'auch', 'das', 'dass', 'dem', 'den', 'der', 'die', 'ein', 'eine', 'einer', 'eines',
  'fuer', 'ist', 'man', 'mit', 'nicht', 'oder', 'sich', 'und', 'von', 'warum', 'was', 'wie', 'zu', 'zum', 'zur'
]);

function normalizeComparable(value) {
  return slugFromWikiName(value || '');
}

function titleTerms(title) {
  return new Set(
    normalizeComparable(title)
      .split('-')
      .filter((term) => term.length >= 3 && !RELATED_TITLE_STOP_WORDS.has(term))
  );
}

function relatedPostScore(currentPost, candidatePost) {
  if (!currentPost || !candidatePost || currentPost.slug === candidatePost.slug) {
    return 0;
  }

  let score = 0;
  const currentCategory = normalizeComparable(currentPost.category);
  const candidateCategory = normalizeComparable(candidatePost.category);

  if (currentCategory && currentCategory === candidateCategory) {
    score += 5;
  }

  const currentTags = new Set(normalizeTags(currentPost.tags).map(normalizeComparable).filter(Boolean));
  const candidateTags = new Set(normalizeTags(candidatePost.tags).map(normalizeComparable).filter(Boolean));

  for (const tag of currentTags) {
    if (candidateTags.has(tag)) {
      score += 3;
    }
  }

  const currentTitleTerms = titleTerms(currentPost.title);
  const candidateTitleTerms = titleTerms(candidatePost.title);

  for (const term of currentTitleTerms) {
    if (candidateTitleTerms.has(term)) {
      score += 1;
    }
  }

  return score;
}

function findRelatedPosts(posts, currentPost, limit = 3) {
  const maxResults = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 3;

  return posts
    .filter((candidate) => candidate.slug !== currentPost.slug)
    .map((candidate) => ({
      post: candidate,
      score: relatedPostScore(currentPost, candidate)
    }))
    .filter(({ score }) => score >= 3)
    .sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }

      const dateDelta = parseDate(b.post.publishedAt) - parseDate(a.post.publishedAt);
      if (dateDelta !== 0) {
        return dateDelta;
      }

      return String(a.post.title || '').localeCompare(String(b.post.title || ''), 'de');
    })
    .slice(0, maxResults)
    .map(({ post }) => post);
}

function renderRelatedPosts(relatedPosts) {
  if (!relatedPosts.length) {
    return '';
  }

  const cards = relatedPosts
    .map((relatedPost) => {
      const title = md.utils.escapeHtml(String(relatedPost.title || relatedPost.slug));
      const excerpt = md.utils.escapeHtml(String(relatedPost.excerpt || ''));
      const category = md.utils.escapeHtml(String(relatedPost.category || 'IT'));
      const date = md.utils.escapeHtml(formatPostDate(relatedPost.date));
      const tags = normalizeTags(relatedPost.tags)
        .slice(0, MAX_VISIBLE_TAGS)
        .map((tag) => `<span class="tag-chip">${md.utils.escapeHtml(tag)}</span>`)
        .join('');

      return `
        <a class="related-post-card" href="/posts/${relatedPost.slug}">
          <p class="meta">${category}${date ? ` · ${date}` : ''}</p>
          <h3>${title}</h3>
          ${excerpt ? `<p>${excerpt}</p>` : ''}
          ${tags ? `<div class="related-post-tags">${tags}</div>` : ''}
        </a>`;
    })
    .join('');

  return `
        <section class="related-posts" aria-labelledby="related-posts-title">
          <p class="eyebrow">Weiterlesen</p>
          <h2 id="related-posts-title">Verwandte Beiträge</h2>
          <div class="related-post-grid">${cards}
          </div>
        </section>`;
}

function getLegalInfo() {
  return {
    operatorName: process.env.LEGAL_OPERATOR_NAME || 'Ivan Babayev',
    operatorRole: process.env.LEGAL_OPERATOR_ROLE || 'AWS Cloud Infrastructure Engineer bei e2n',
    operatorLocation: process.env.LEGAL_OPERATOR_LOCATION || 'Würzburg, Bayern, Deutschland',
    street: process.env.LEGAL_STREET || '[Straße und Hausnummer]',
    postalCity: process.env.LEGAL_POSTAL_CITY || '[PLZ Ort]',
    country: process.env.LEGAL_COUNTRY || 'Deutschland',
    email: process.env.LEGAL_EMAIL || '[deine-email@example.com]',
    phone: process.env.LEGAL_PHONE || '[optional]',
    contentResponsible: process.env.LEGAL_CONTENT_RESPONSIBLE || 'Ivan Babayev',
    contentAddress: process.env.LEGAL_CONTENT_ADDRESS || '[Anschrift wie oben]'
  };
}

// Article frontmatter supplies the visible H1. Keep the Markdown H1 in the
// source/RSS exports, but avoid rendering the same heading twice on the page.
function removeDuplicateArticleHeading(html, title) {
  const rendered = String(html || '');
  const opening = rendered.match(/^\s*<h1(?:\s[^>]*)?>([\s\S]*?)<\/h1>\s*/i);
  if (!opening) return rendered;

  const compact = (value) => String(value).replace(/\s+/g, ' ').trim();
  const headingText = compact(opening[1].replace(/<[^>]*>/g, ''));
  const escapedTitle = compact(md.utils.escapeHtml(String(title || '')));
  return headingText === escapedTitle ? rendered.slice(opening[0].length) : rendered;
}

// Previous (older) and next (newer) article in publication order.
function findAdjacentPosts(posts, currentPost) {
  const index = posts.findIndex((candidate) => candidate.slug === currentPost.slug);
  if (index < 0) return {};
  return { newer: posts[index - 1] || null, older: posts[index + 1] || null };
}

function renderPostPager({ newer = null, older = null } = {}) {
  if (!newer && !older) return '';
  const link = (post, rel, label) => (post
    ? `<a class="post-pager__link post-pager__link--${rel}" href="/posts/${encodeURIComponent(post.slug)}" rel="${rel}"><span class="post-pager__label">${label}</span><span class="post-pager__title">${md.utils.escapeHtml(String(post.title || post.slug))}</span></a>`
    : '<span class="post-pager__link post-pager__link--empty" aria-hidden="true"></span>');
  return `<nav class="post-pager" aria-label="Weitere Artikel">${link(older, 'prev', '← Älterer Artikel')}${link(newer, 'next', 'Neuerer Artikel →')}</nav>`;
}

function renderPostPage(post, relatedPosts = [], adjacentPosts = {}) {
  const category = String(post.category || 'IT');
  const formattedDate = formatPostDate(post.date);
  const readingTime = Number(post.readingTime) || 1;
  const tags = normalizeTags(post.tags).slice(0, MAX_VISIBLE_TAGS);
  const heroPath = `/blog/${slugFromWikiName(category) || 'it'}`;
  const heroTopic = tags[0] || category;
  const heroExcerpt = String(post.excerpt || '').trim();
  const meta = `${md.utils.escapeHtml(category)} · ${md.utils.escapeHtml(formattedDate)} · ${readingTime} Min. Lesezeit`;
  const visibleTagCount = 4;
  const hiddenTagCount = Math.max(0, tags.length - visibleTagCount);
  const tagsHtml = tags
    .map((tag, index) => `<span class="tag-chip"${index >= visibleTagCount ? ' data-extra-tag hidden' : ''}>${md.utils.escapeHtml(tag)}</span>`)
    .join('')
    + (hiddenTagCount
      ? `<button class="tag-chip tag-toggle" type="button" data-tag-toggle data-hidden-count="${hiddenTagCount}" aria-expanded="false" aria-label="${hiddenTagCount} weitere Tags anzeigen">+${hiddenTagCount}</button>`
      : '');
  const relatedPostsHtml = renderRelatedPosts(relatedPosts);
  const coverStyle = articleCoverStyle(post);
  const articleBodyHtml = removeDuplicateArticleHeading(post.html, post.title);

  return `<!doctype html>
<html lang="de">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${md.utils.escapeHtml(String(post.title || ''))} | Kernel Notes</title>
    <meta name="description" content="${md.utils.escapeHtml(String(post.excerpt || ''))}" />
    <link rel="alternate" type="application/rss+xml" title="Kernel Notes RSS" href="/rss.xml" />
    <link rel="stylesheet" href="/styles.css?v=20261218-6" />
    <link rel="stylesheet" href="/image-viewer.css?v=20260819-3" />
    <link rel="stylesheet" href="/assets/related-posts.css" />
    <link rel="stylesheet" href="/assets/css/glossary.css" />
    <link rel="stylesheet" href="/assets/css/article-metrics.css?v=20261218-3" />
  </head>
  <body class="post-detail">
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

    <main>
      <article class="post-page" data-post-slug="${md.utils.escapeHtml(String(post.slug || ''))}">
        <div class="reading-progress-line" data-reading-progress role="progressbar" aria-label="Lesefortschritt" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
          <span class="reading-progress-line__fill" data-reading-progress-bar></span>
        </div>
        <section class="terminal-post terminal-post--article${coverStyle ? ' terminal-post--has-cover' : ''}" aria-label="Artikel im Terminal"${coverStyle ? ` style="${coverStyle}"` : ''}>
          <div class="terminal-chrome">
            <button class="terminal-dot terminal-dot-red" type="button" data-terminal-action="overview" aria-label="Zurück zur Übersicht"></button>
            <button class="terminal-dot terminal-dot-yellow" type="button" data-terminal-action="restore" aria-label="Terminal wiederherstellen"></button>
            <button class="terminal-dot terminal-dot-green" type="button" data-terminal-action="maximize" aria-label="Terminal maximieren"></button>
            <p class="terminal-title">live-terminal://kernel-notes/${md.utils.escapeHtml(String(post.title || ''))}</p>
          </div>

          <header class="article-hero${coverStyle ? ' article-hero--has-cover' : ''}" data-article-hero>
            <div class="article-hero__chrome" aria-hidden="true">
              <span class="article-hero__path">${md.utils.escapeHtml(heroPath)}</span>
              <span class="article-hero__topic"># ${md.utils.escapeHtml(String(heroTopic).toLowerCase())}</span>
            </div>

            <p class="meta article-meta">
              <span class="article-meta__item">
                <svg class="article-meta__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.75 6.75h6l1.5 2.25h9v8.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6.75Z"/><path d="M3.75 9h16.5"/></svg>
                <span>${md.utils.escapeHtml(category)}</span>
              </span>
              <span class="article-meta__separator" aria-hidden="true">·</span>
              <span class="article-meta__item">
                <svg class="article-meta__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.75 3v3M17.25 3v3M4.5 8.25h15M5.25 5.25h13.5a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H5.25a1.5 1.5 0 0 1-1.5-1.5v-12a1.5 1.5 0 0 1 1.5-1.5Z"/></svg>
                <span>${md.utils.escapeHtml(formattedDate)}</span>
              </span>
              <span class="article-meta__separator" aria-hidden="true">·</span>
              <span class="article-meta__item">
                <svg class="article-meta__icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.25"/><path d="M12 7.5v5.25l3.5 2"/></svg>
                <span>${readingTime} Min. Lesezeit</span>
              </span>
              <span class="sr-only">${meta}</span>
            </p>

            <div class="article-hero__body">
              <h1 class="article-title">${md.utils.escapeHtml(String(post.title || ''))}</h1>
              <span class="article-hero__prompt" aria-hidden="true">
                <svg viewBox="0 0 64 48" focusable="false">
                  <path d="M15 12 31 24 15 36"></path>
                  <path d="M36 36h14"></path>
                </svg>
              </span>
            </div>

            ${heroExcerpt ? `<p class="article-hero__excerpt">${md.utils.escapeHtml(heroExcerpt)}</p>` : ''}
          </header>
          <div class="post-content terminal-content">${articleBodyHtml}</div>
        </section>

        <aside class="article-post-meta" aria-label="Artikelinformationen und Tags">
          <div class="article-metrics" aria-label="Artikelinformationen">
            <span class="article-metric" tabindex="0" data-tooltip="Aufrufe – wie oft dieser Artikel geöffnet wurde." aria-label="Aufrufe: Anzahl der Seitenaufrufe dieses Artikels.">
              <span class="article-metric__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" focusable="false"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="2.8"/></svg></span>
              <strong data-article-metric="views">–</strong>
            </span>
            <span class="article-metric" tabindex="0" data-tooltip="Likes – wie viele Leser diesen Artikel hilfreich fanden." aria-label="Likes: Anzahl der Likes für diesen Artikel.">
              <span class="article-metric__icon" aria-hidden="true">♡</span>
              <strong data-article-metric="likes">–</strong>
            </span>
          </div>
          ${tagsHtml ? `<div class="tag-list" aria-label="Tags">${tagsHtml}</div>` : ''}
        </aside>
        <section class="article-engagement" aria-labelledby="article-engagement-title">
          <h2 id="article-engagement-title">Hat dir der Artikel geholfen?</h2>
          <p>Deine Rückmeldung hilft dabei, die Inhalte gezielt zu verbessern.</p>
          <div class="article-engagement__actions">
            <button class="article-action article-action--primary article-like" type="button" data-article-like aria-pressed="false">
              <span class="article-action__icon" data-like-icon aria-hidden="true">♡</span>
              <span data-like-label>Gefällt mir</span>
            </button>
            <details class="article-download">
              <summary class="article-action article-download__summary">
                <span class="article-action__icon" aria-hidden="true">↓</span>
                <span>Herunterladen</span>
              </summary>
              <div class="article-download__menu" role="group" aria-label="Artikel herunterladen">
                <a href="/download/${encodeURIComponent(post.slug)}.epub" download>
                  <strong>EPUB</strong>
                  <span>E-Book mit Cover & Metadaten</span>
                </a>
                <a href="/download/${encodeURIComponent(post.slug)}.pdf" download data-pdf-download data-pdf-slug="${md.utils.escapeHtml(String(post.slug || ''))}">
                  <strong>PDF</strong>
                  <span>als LaTeX-Publikation gesetzt</span>
                </a>
              </div>
            </details>
            <button class="article-action article-action--share" type="button" data-article-share>
              <span class="article-action__icon" aria-hidden="true">↗</span>
              <span>Teilen</span>
            </button>
          </div>
          <p class="article-action-status" data-article-action-status aria-live="polite"></p>
        </section>
        ${relatedPostsHtml}
        ${renderPostPager(adjacentPosts)}
      </article>
    </main>
    <script src="https://cdn.jsdelivr.net/npm/medium-zoom@1.1.0/dist/medium-zoom.min.js"></script>
    <script>
      document.querySelectorAll('.terminal-content img').forEach((image) => {
        image.loading = 'lazy';
        image.decoding = 'async';
      });

      if (typeof mediumZoom === 'function') {
        mediumZoom('.terminal-content img', {
          margin: 24,
          background: 'rgba(8, 12, 18, 0.94)',
          scrollOffset: 60
        });
      }
    </script>
    <script src="/script.js?v=20261218-1"></script>
    <script src="/assets/article-hero-motion.js?v=20261218-1" defer></script>
    <script src="/assets/nav-scroll-cue.js" defer></script>
    <script src="/assets/glossary.js" defer></script>
    <script src="/assets/article-analytics.js?v=20261218-3" defer></script>
    <script src="/assets/pdf-download.js?v=20260926-1" defer></script>
    <script type="module">
      import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@13/dist/mermaid.esm.min.mjs';

      const mermaidBlocks = document.querySelectorAll('.mermaid');
      if (mermaidBlocks.length) {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'dark'
        });
        // Mermaid emits role="img" without a name: label every diagram by its node texts.
        mermaid.run({ nodes: mermaidBlocks }).then(() => {
          mermaidBlocks.forEach((block) => {
            const svg = block.querySelector('svg');
            if (!svg || svg.getAttribute('aria-label') || svg.getAttribute('aria-labelledby')) return;
            const labels = [...svg.querySelectorAll('.nodeLabel, text')]
              .map((node) => node.textContent.trim())
              .filter((text, index, all) => text && all.indexOf(text) === index);
            svg.setAttribute('aria-label', 'Diagramm: ' + (labels.join(', ').slice(0, 200) || 'ohne Beschriftung'));
          });
        }).catch(() => {});
      }
    </script>
  </body>
</html>`;
}

function registerRoutes(app, options = {}) {
  const postsDir = options.postsDir;
  const siteUrl = options.siteUrl;
  const ebookExporterLoader = options.ebookExporterLoader || (() => require('./lib/ebook-export'));
  const epubCache = new Map();
  const epubPending = new Map();
  const epubCacheMaxEntries = Math.max(
    0,
    Number.parseInt(
      String(options.epubCacheMaxEntries ?? process.env.EPUB_CACHE_MAX_ENTRIES ?? '4'),
      10
    ) || 0
  );
  let epubBuildTail = Promise.resolve();

  function epubCacheKey(post) {
    const payload = JSON.stringify({
      slug: post.slug,
      version: post.version,
      updatedAt: post.updatedAt,
      title: post.title,
      excerpt: post.excerpt,
      coverTitle: post.coverTitle,
      coverSubtitle: post.coverSubtitle,
      coverImage: post.coverImage,
      category: post.category,
      tags: post.tags,
      date: post.date,
      html: post.html
    });

    return createHash('sha256').update(payload).digest('hex');
  }

  function rememberEpub(key, content) {
    if (epubCacheMaxEntries <= 0) return;

    epubCache.delete(key);
    epubCache.set(key, content);

    while (epubCache.size > epubCacheMaxEntries) {
      const oldestKey = epubCache.keys().next().value;
      epubCache.delete(oldestKey);
    }
  }

  function enqueueEpubBuild(task) {
    const run = epubBuildTail
      .catch(() => undefined)
      .then(task);

    epubBuildTail = run.catch(() => undefined);
    return run;
  }

  function buildArticleEpubCached(post, exporter, exportOptions) {
    const key = epubCacheKey(post);
    const cached = epubCache.get(key);

    if (cached) {
      epubCache.delete(key);
      epubCache.set(key, cached);
      return Promise.resolve(cached);
    }

    const pending = epubPending.get(key);
    if (pending) return pending;

    const build = enqueueEpubBuild(async () => {
      const content = await exporter.buildArticleEpub(post, exportOptions);
      const buffer = Buffer.isBuffer(content) ? content : Buffer.from(content);
      rememberEpub(key, buffer);
      return buffer;
    }).finally(() => {
      epubPending.delete(key);
    });

    epubPending.set(key, build);
    return build;
  }
  const pdfServiceUrl = String(
    options.pdfServiceUrl
      || process.env.PDF_SERVICE_URL
      || ''
  ).replace(/\/+$/, '');

  async function proxyPdfControl(slug, action, method = 'GET') {
    if (!pdfServiceUrl) {
      return { status: 503, body: { ready: false, preparing: false, message: 'PDF service unavailable' } };
    }

    const response = await globalThis.fetch(
      `${pdfServiceUrl}/${action}/${encodeURIComponent(slug)}`,
      {
        method,
        headers: { Accept: 'application/json' },
        signal: globalThis.AbortSignal.timeout(5000)
      }
    );

    const body = await response.json().catch(() => ({
      ready: false,
      preparing: false
    }));

    return { status: response.status, body };
  }

  // Jeder Artikelaufruf würde sonst eine Anfrage an den PDF-Dienst auslösen.
  const pdfWarmedAt = new Map();
  const PDF_WARM_INTERVAL_MS = 10 * 60 * 1000;

  // Opt-in: every article view would otherwise queue a LaTeX render, and a
  // crawler walking all posts saturates the serialized PDF service. The old
  // layered server never reached this code (its /posts route shadowed it), so
  // production behaviour stays "off" unless explicitly enabled.
  const prewarmPdf = String(options.prewarmPdf ?? process.env.PDF_PREWARM ?? '').toLowerCase() === 'true';

  function warmPdfInBackground(slug) {
    if (!prewarmPdf || !pdfServiceUrl) return;
    const now = Date.now();
    if (now - (pdfWarmedAt.get(slug) || 0) < PDF_WARM_INTERVAL_MS) return;
    pdfWarmedAt.set(slug, now);
    void proxyPdfControl(slug, 'prepare', 'POST').catch((error) => {
      console.warn(`Could not prewarm PDF for ${slug}: ${error.message}`);
    });
  }

  // Hosts that cannot mount a single file (Docker volumes on Hetzner) deliver the
  // generated cover stylesheet from another location.
  app.get('/assets/css/article-covers.css', (req, res, next) => {
    const override = process.env.ARTICLE_COVERS_CSS;
    if (!override) return next();
    res.type('text/css').sendFile(path.resolve(override), (error) => {
      if (error) next();
    });
  });
  app.use('/assets', express.static(path.join(root, 'assets')));
  app.get('/snippets/manifest.json', async (_req, res) => {
    try {
      const posts = await readPosts(postsDir);
      res.json(posts.flatMap((post) => post.snippets));
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Could not load snippet manifest' });
    }
  });
  app.get('/build-info.json', buildInfoHandler(root));
  const serveRoot = express.static(root, { extensions: ['html'] });
  app.use((req, res, next) => (isPublicRootPath(req.path) ? serveRoot(req, res, next) : next()));

  app.get('/api/legal-info', (_req, res) => {
    res.json(getLegalInfo());
  });

  app.get('/api/sources', async (_req, res) => {
    try {
      const [catalog, posts] = await Promise.all([
        readSourceCatalog(postsDir),
        readPosts(postsDir)
      ]);
      res.json(mergeCoverSources(catalog, posts));
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Could not load source catalog' });
    }
  });

  app.get('/api/posts', async (_req, res) => {
    try {
      const posts = await readPosts(postsDir);
      const dto = posts.map(({ slug, title, date, category, tags, excerpt, readingTime }) => ({
        slug,
        title,
        date,
        category,
        tags,
        excerpt,
        readingTime
      }));
      res.json(dto);
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Could not load posts' });
    }
  });

  app.post('/api/pdf/:slug/prepare', async (req, res) => {
    try {
      const posts = await readPosts(postsDir);
      const post = resolvePostBySlug(posts, req.params.slug);
      if (!post) {
        res.status(404).json({ ready: false, preparing: false, message: 'Post not found' });
        return;
      }

      const result = await proxyPdfControl(post.slug, 'prepare', 'POST');
      res.set('Cache-Control', 'no-store');
      res.status(result.status).json(result.body);
    } catch (error) {
      console.error(error);
      res.status(503).json({ ready: false, preparing: false });
    }
  });

  app.get('/api/pdf/:slug/status', async (req, res) => {
    try {
      const posts = await readPosts(postsDir);
      const post = resolvePostBySlug(posts, req.params.slug);
      if (!post) {
        res.status(404).json({ ready: false, preparing: false, message: 'Post not found' });
        return;
      }

      const result = await proxyPdfControl(post.slug, 'status');
      res.set('Cache-Control', 'no-store');
      res.status(result.status).json(result.body);
    } catch (error) {
      console.error(error);
      res.status(503).json({ ready: false, preparing: false });
    }
  });

  app.get('/rss.xml', async (_req, res) => {
    try {
      const posts = await readPosts(postsDir);
      res.set('Content-Type', 'application/rss+xml; charset=utf-8');
      res.set('Cache-Control', 'public, max-age=300');
      res.status(200).send(generateRssFeed(posts, siteUrl));
    } catch (error) {
      console.error(error);
      res.status(500).send('Could not generate RSS feed');
    }
  });

  app.get('/glossary', (_req, res) => {
    res.html(renderGlossaryPage());
  });

  app.get('/download/:file', async (req, res) => {
    const match = String(req.params.file || '').match(/^(.+)\.(epub|pdf)$/i);
    if (!match) {
      res.status(404).send('Download not found');
      return;
    }

    const [, requestedSlug, rawFormat] = match;
    const format = rawFormat.toLowerCase();

    try {
      const posts = await readPosts(postsDir);
      const post = resolvePostBySlug(posts, requestedSlug);

      if (!post) {
        res.status(404).send('Post not found');
        return;
      }

      const exporter = await Promise.resolve(ebookExporterLoader());
      const exportOptions = {
        siteUrl: getSiteUrl(siteUrl),
        assetRoot: root
      };
      const content = format === 'epub'
        ? await buildArticleEpubCached(post, exporter, exportOptions)
        : await exporter.buildArticlePdf(post, exportOptions);

      res.set('Content-Type', format === 'epub' ? 'application/epub+zip' : 'application/pdf');
      res.set('Content-Disposition', `attachment; filename="${post.slug}.${format}"`);
      res.set('Cache-Control', 'public, max-age=3600');
      res.status(200).send(content);
    } catch (error) {
      console.error(error);
      res.status(500).send('Could not generate article download');
    }
  });

  app.get('/posts/:slug', async (req, res) => {
    try {
      const posts = await readPosts(postsDir);
      const post = resolvePostBySlug(posts, req.params.slug);

      if (!post) {
        sendNotFound(req, res);
        return;
      }

      warmPdfInBackground(post.slug);
      const relatedPosts = findRelatedPosts(posts, post, 3);
      let html = renderPostPage(post, relatedPosts, findAdjacentPosts(posts, post));
      if (options.decoratePostPage) {
        html = await options.decoratePostPage(html, post);
      }
      res.html(html);
    } catch (error) {
      console.error(error);
      res.status(500).send('Could not render post');
    }
  });

  app.get('/healthz', (_req, res) => {
    res.status(200).send('ok');
  });

  // Stand von Software und Beiträgen; der Failover-Tracker vergleicht damit
  // K3s mit dem Hetzner-Fallback.
  app.get(
    '/healthz/fingerprint',
    fingerprintHandler(
      () => path.resolve(getPostsDir(postsDir)),
      () => readBuildInfo(root).version
    )
  );

  // Express 5 requires a named wildcard; wrapping it in braces also matches '/'.
  // '/' itself is served by the static pages before this; anything reaching
  // here is unknown and gets a real 404 instead of the start page with 200.
  app.get('/{*splat}', (req, res) => {
    if (req.path === '/') {
      res.sendFile(path.join(root, 'index.html'));
      return;
    }
    sendNotFound(req, res);
  });

  return app;
}

// Standalone app with the core routes only (used by tests). Production
// composes the full site in app.js.
function createApp(options = {}) {
  const app = express();
  app.disable('x-powered-by');
  installHtmlResponder(app);
  return registerRoutes(app, options);
}

module.exports = {
  createApp,
  registerRoutes,
  getPostsDir,
  getSiteUrl,
  coverSourceId,
  coverAuthorFromCredit,
  coverSourceRecord,
  appendCoverSourceReference,
  mergeCoverSources,
  slugify,
  excerptFromBody,
  parseDate,
  normalizeTags,
  slugFromWikiName,
  resolveWikiTargetSlug,
  transformWikiLinks,
  inferDateFromSlug,
  recoverMetadata,
  resolvePostBySlug,
  escapeXml,
  escapeCdata,
  absolutizeHtml,
  rssDate,
  generateRssFeed,
  relatedPostScore,
  findRelatedPosts,
  findAdjacentPosts,
  renderRelatedPosts,
  getLegalInfo,
  isPublicRootPath,
  readPosts,
  renderGlossaryPage,
  renderPostPage
};
