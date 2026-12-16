import { webUrlSchema, newsSources, approvedNewsSource, type ScienceTopic } from '@dorpon/shared';
import { load } from 'cheerio';
import Parser from 'rss-parser';
import { SourceModel } from '../models/source.model.js';
import { AppError } from '../middleware/error.middleware.js';
import { fetchFeed, fetchPublicPage } from './feed-http.js';

export type ScrapedArticle = {
  name: string;
  url: string;
  title: string;
  snippet: string;
  publishedDate: Date;
  topic?: ScienceTopic;
  discovery?: boolean;
  views?: number;
  popularityRank?: number;
};

const parser = new Parser<Record<string, unknown>, { atomUpdated?: string; views?: string; viewCount?: string }>({
  customFields: { item: [['a10:updated', 'atomUpdated'], 'views', 'viewCount'] },
});
const DAY = 24 * 60 * 60 * 1000;
const trackingParams = /^(utm_.+|fbclid|gclid|mc_cid|mc_eid)$/i;

export function publishedViews(value: unknown) {
  if (typeof value !== 'string' || !/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value.trim())) return undefined;
  const count = Number(value.replaceAll(',', ''));
  return Number.isSafeInteger(count) && count > 0 ? count : undefined;
}

const popularPage = 'https://phys.org/sort/popular/1d/';

export function popularLinks(html: string) {
  const document = load(html);
  const ranks = new Map<string, number>();
  // The numeric badges are comments and shares. Only use the publisher's ordering.
  document('article.sorted-article h3 a.news-link[href]').each((_, link) => {
    const url = articleUrl(document(link).attr('href')!, new URL(popularPage));
    if (url && approvedNewsSource(url)?.domain === 'phys.org' && !ranks.has(url)) ranks.set(url, ranks.size + 1);
  });
  return ranks;
}

export async function addPopularityRanks(articles: ScrapedArticle[], signal: AbortSignal) {
  const candidates = articles.filter(item => approvedNewsSource(item.url)?.domain === 'phys.org');
  if (!candidates.length) return;
  try {
    const ranks = popularLinks((await fetchPublicPage(popularPage, signal)).html);
    for (const item of candidates) item.popularityRank = ranks.get(item.url);
  } catch (error) {
    signal.throwIfAborted();
    console.warn('Publisher popularity unavailable', { errorType: error instanceof Error ? error.name : 'Unknown' });
  }
}

function cleanText(html: string) {
  const document = load(html, {}, false);
  document('script, style, iframe, noscript, template').remove();
  document('br').replaceWith(' ');
  document('p, div, li').append(' ');
  return document.root().text().replace(/\s+/g, ' ').trim();
}

function articleUrl(rawUrl: string, feedUrl: URL) {
  if (!URL.canParse(rawUrl, feedUrl)) return undefined;
  const url = new URL(rawUrl, feedUrl);
  if (!webUrlSchema.safeParse(url.href).success) return undefined;
  url.hash = '';

  for (const key of [...url.searchParams.keys()]) {
    if (trackingParams.test(key)) url.searchParams.delete(key);
  }
  return url.href;
}

export async function scrapeRecentArticles(now: Date, signal: AbortSignal, latest = false) {
  const sources = await SourceModel.find({ isActive: true, url: { $in: newsSources.map(({ url }) => url) } }).sort({ _id: 1 }).lean();
  const articles = new Map<string, ScrapedArticle>();
  const failedSources: string[] = [];
  const oldest = latest ? Number.NEGATIVE_INFINITY : now.getTime() - DAY;

  for (let offset = 0; offset < sources.length; offset += 6) {
    signal.throwIfAborted();
    await Promise.all(sources.slice(offset, offset + 6).map(async (source) => {
      try {
        const { xml, url: feedUrl } = await fetchFeed(source.url, signal);
        const feed = await parser.parseString(xml);
        for (const item of feed.items) {
          if (!item.link || !item.title) continue;
          const publishedDate = new Date(item.isoDate ?? item.pubDate ?? item.atomUpdated ?? '');
          const timestamp = publishedDate.getTime();
          if (!Number.isFinite(timestamp) || timestamp < oldest || timestamp > now.getTime()) continue;

          const url = articleUrl(item.link, feedUrl);
          const title = cleanText(item.title).slice(0, 280);
          const outlet = url ? approvedNewsSource(url) : undefined;
          if (!url || !title || !outlet) continue;

          const article = {
            name: outlet.name,
            views: publishedViews(item.views ?? item.viewCount),
            url,
            title,
            snippet: cleanText(item.content ?? item.contentSnippet ?? item.summary ?? '').slice(0, 1100),
            publishedDate,
          };

          const existing = articles.get(url);
          if (!existing || article.snippet.length > existing.snippet.length) articles.set(url, article);
        }
      } catch (error) {
        signal.throwIfAborted();
        failedSources.push(source.name);
        console.warn('RSS feed failed', {
          source: source.name,
          errorType: error instanceof Error ? error.name : 'Unknown',
        });
      }
    }));
  }

  if (sources.length > 0 && failedSources.length === sources.length) {
    throw new AppError(502, 'FEEDS_UNAVAILABLE', 'All active RSS feeds failed');
  }
  return {
    articles: [...articles.values()].sort((a, b) => a.url.localeCompare(b.url)),
    activeSources: sources.length,
    failedSources: failedSources.sort(),
  };
}
