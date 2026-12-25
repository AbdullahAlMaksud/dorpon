import 'server-only';
import { unstable_cache } from 'next/cache';
import { setTimeout as pause } from 'node:timers/promises';
import { articleSchema, newsListSchema } from '@dorpon/shared';
import type { Category, ScienceTopic } from '@dorpon/shared';
import type { ZodType } from 'zod';

export function apiUrl(path: string) {
  const origin = process.env.NEWS_API_URL;
  if (!origin) throw new Error('NEWS_API_URL must identify the news server');
  const base = new URL(origin);
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password) {
    throw new Error('NEWS_API_URL must be an HTTP(S) URL without credentials');
  }
  return new URL(path, base);
}

async function read<T>(path: string, schema: ZodType<T>, cacheSeconds?: number, empty?: (value: T) => boolean) {
  const url = apiUrl(path);
  // Allow a sleeping instance to start within the page's 120-second budget.
  for (let attempt = 0; ; attempt++) {
    let response: Response | undefined;
    try {
      response = await fetch(url, {
        ...(cacheSeconds === undefined ? { cache: 'no-store' as const } : { next: { revalidate: cacheSeconds } }),
        signal: AbortSignal.timeout(30000),
      });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error('News API returned HTTP ' + response.status);
      const result = schema.parse(await response.json());
      if (!empty?.(result)) return result;
      throw new Error('Unexpected empty front page');
    } catch (error) {
      if (attempt >= 2 || (response && !response.ok && response.status < 500 && response.status !== 408)) throw error;
      await pause(attempt === 0 ? 2000 : 6000);
    }
  }
}

// Cache validated listings only. A failed background refresh leaves the last good edition intact.
const cachedListing = unstable_cache(async (url: string, frontPage: boolean) => {
  const news = await read(url, newsListSchema, undefined,
    result => frontPage && result.articles.length === 0);
  if (!news) throw new Error('The news listing is unavailable');
  return news;
}, ['news-list-v1'], { revalidate: 30 });

export async function fetchSitemapNews(page: number) {
  const news = await read('/api/v1/news?limit=50&page=' + page, newsListSchema, 3600);
  if (!news) throw new Error('The news sitemap is unavailable');
  return news;
}

const listingSize = 12;
// The home page has one lead, four briefs and two rows of four stories.
const frontPageSize = 1 + 4 + 8;

export async function fetchNews(category: Category | undefined, page: number, sort?: 'latest' | 'ranked', q?: string, topic?: ScienceTopic) {
  const firstPageSize = category || topic || q || sort === 'latest' ? listingSize : frontPageSize;
  const limit = page === 1 ? firstPageSize : listingSize;
  const offset = page === 1 ? 0 : firstPageSize + (page - 2) * listingSize;
  const params = new URLSearchParams({ page: String(page), limit: String(limit), offset: String(offset) });
  if (q) params.set('q', q);
  if (sort) params.set('sort', sort);
  if (category) params.set('category', category);
  if (topic) params.set('topic', topic);
  const path = '/api/v1/news?' + params;
  const news = q ? await read(path, newsListSchema)
    : await cachedListing(apiUrl(path).href, page === 1 && !category && !topic);
  if (!news) throw new Error('The news listing is unavailable');
  // Older API instances return ranked pages and ignore the new query parameters.
  if (q) news.articles = news.articles.filter(article => article.title.includes(q));
  if (sort === 'latest') news.articles.sort((a, b) => b.publishedDate.localeCompare(a.publishedDate));
  return { ...news, offset };
}

export function fetchArticle(id: string) {
  return read('/api/v1/news/' + encodeURIComponent(id), articleSchema);
}
