import { load } from 'cheerio';
import { articlePlainText, type ArticleBlock } from '@dorpon/shared';
import { rows } from '../config/db.js';
import { parseArticlePage } from './article-content.service.js';
import { fetchPublicPage } from './feed-http.js';

const brands = 'https://www.people.inc/brands';
const stories = 'https://www.ripleys.com/stories';
const sitemap = 'https://www.ripleys.com/sitemap.xml';
const publishers = [
  { name: "Reader’s Digest", index: 'https://www.rd.com/', path: '(?:article|list)/[a-z0-9-]+' },
  { name: 'National Geographic Kids', index: 'https://kids.nationalgeographic.com/history', path: 'history/article/[a-z0-9-]+' },
  { name: "Ripley’s Believe It or Not!", index: stories, path: 'stories/[a-z0-9-]+' },
  { name: 'ThoughtCo', index: 'https://www.thoughtco.com/', path: '[a-z0-9-]+-[0-9]{6,}' },
  { name: 'Lifewire', index: 'https://www.lifewire.com/', path: '[a-z0-9-]+-[0-9]{6,}' },
  { name: 'Treehugger', index: 'https://www.treehugger.com/', path: '[a-z0-9-]+-[0-9]{6,}', viaDirectory: true },
  { name: 'TripSavvy', index: 'https://www.tripsavvy.com/', path: '[a-z0-9-]+-[0-9]{6,}', viaDirectory: true },
].map(source => ({
  ...source, host: new URL(source.index).hostname,
  pattern: '^https://' + new URL(source.index).hostname.replaceAll('.', '[.]') + '/' + source.path + '/?$',
}));

export const publisherPattern = publishers.map(source => source.pattern).join('|');
const articlePatterns = publishers.map(source => new RegExp(source.pattern, 'i'));

export function isPublisherArticle(url: string) {
  return articlePatterns.some(pattern => pattern.test(url));
}

export function wordCount(body: ArticleBlock[]) {
  return articlePlainText(body).join(' ').match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}

function links(html: string, index: string) {
  const xml = index === sitemap;
  const $ = load(html, { xml });
  const urls = new Set<string>();
  const selector = xml ? 'loc' : $('a.mntl-document-card').length ? 'a.mntl-document-card[href]' : 'a[href]';
  for (const node of $(selector).toArray()) {
    const raw = xml ? $(node).text().trim() : $(node).attr('href');
    if (!raw || !URL.canParse(raw, index)) continue;
    const url = new URL(raw, index);
    if (url.username || url.password || url.port || !['http:', 'https:'].includes(url.protocol)) continue;
    url.hash = url.search = '';
    url.protocol = 'https:';
    urls.add(url.href);
  }
  return [...urls];
}

export async function discoverFeatures(signal: AbortSignal, request = fetchPublicPage) {
  // People Inc. is a directory. Only follow explicitly supported editorial brands.
  const indexes = [brands, sitemap, ...publishers.filter(p => !p.viaDirectory).map(p => p.index)];
  async function readIndex(index: string) {
    try {
      const { html } = await request(index, signal, value => value === index || value === index + '/');
      return links(html, index);
    } catch {
      signal.throwIfAborted();
      return [];
    }
  }
  const pages = new Map(await Promise.all(indexes.map(async index => [index, await readIndex(index)] as const)));
  const brandHosts = new Set(pages.get(brands)?.map(url => new URL(url).hostname.replace(/^www\./, '')));
  await Promise.all(publishers.map(async publisher => {
    if (publisher.viaDirectory && brandHosts.has(publisher.host.replace(/^www\./, ''))) {
      pages.set(publisher.index, await readIndex(publisher.index));
    }
  }));
  return publishers.map(({ name, index }, i) => {
    const candidates = [...(pages.get(index) ?? [])];
    if (index === stories) candidates.push(...(pages.get(sitemap) ?? []));
    const urls = [...new Set(candidates.filter(url => articlePatterns[i]!.test(url)))];
    return { name, urls };
  });
}

export async function readFeature(url: string, signal: AbortSignal, request = fetchPublicPage) {
  const i = articlePatterns.findIndex(pattern => pattern.test(url));
  if (i < 0) throw new Error('Unapproved feature');
  const page = await request(url, signal, value => articlePatterns[i]!.test(value));
  const $ = load(page.html);
  const title = $('h1').first().text().replace(/\s+/g, ' ').trim();
  if (!title || title.length > 300) throw new Error('Invalid feature headline');
  const source = { name: publishers[i]!.name, url: page.url.href };
  // Short features must not grow to include recommendations or sharing controls.
  const root = $('.Article__Content, main .body, .mntl-sc-page, .entry-content').first();
  if (root.length) {
    root.find('.share, .mntl-sc-block-adslot, .mntl-commerce-btn, .mntl-feedback, .mntl-document-card').remove();
    root.find('.mntl-sc-block-universal-callout').filter((_, node) => {
      const items = $(node).find('li');
      return items.length > 0 && items.toArray().every(li => $(li).text().trim() === $(li).find('a').text().trim());
    }).remove();
    root.find('p').filter((_, p) => /order your copy today|ripley.s believe it or not! wired into weird/i.test($(p).text())).remove();
    // Preserve structured access restrictions even when metadata is inside the body.
    $('body script[type="application/ld+json"]').appendTo('head');
    $('body').html('<article>' + root.html() + '</article>');
  }
  const { body, paragraphs, coverImages } = parseArticlePage($.html(), source.url);
  return { source, title, body, paragraphs, coverImages, sourceWords: wordCount(body) };
}

export async function collectFeatures(now: Date, signal: AbortSignal) {
  const sources = await discoverFeatures(signal);
  const published = new Set((await rows<{url:string}>(`SELECT "translatedSource"->>'url' AS url FROM articles
    WHERE category='facts' AND "translatedSource"->>'url'=ANY($1)`, [sources.flatMap(source => source.urls)])).map(row => row.url));
  const active = sources.filter(source => source.urls.length);
  const candidates = active.map(({ urls }) => {
    const unseen = urls.filter(url => !published.has(url));
    // Rotate archive links while retaining the publisher's lead items.
    const archive = unseen.slice(2);
    const offset = Math.floor(+now / 86400000) * 7 % Math.max(1, archive.length);
    return [...unseen.slice(0, 2), ...archive.slice(offset), ...archive.slice(0, offset)];
  });
  const features: Awaited<ReturnType<typeof readFeature>>[] = [];
  const seen = new Set(published);
  // At most one simultaneous article request per publisher.
  for (let round = 0; round < 8 && features.length < 12; round++) {
    const batch = await Promise.all(candidates.map(async urls => {
      const url = urls[round];
      if (!url) return;
      try { return await readFeature(url, signal); }
      catch { signal.throwIfAborted(); }
    }));
    for (const feature of batch) {
      if (!feature || seen.has(feature.source.url)) continue;
      seen.add(feature.source.url);
      features.push(feature);
    }
  }
  return { features, active: active.length, failed: sources.filter(s => !s.urls.length).map(s => s.name) };
}
