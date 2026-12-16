import 'server-only';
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

async function read<T>(path: string, schema: ZodType<T>, cacheSeconds?: number) {
  const response = await fetch(apiUrl(path), {
    ...(cacheSeconds === undefined ? { cache: 'no-store' as const } : { next: { revalidate: cacheSeconds } }),
    signal: AbortSignal.timeout(90000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('News API returned HTTP ' + response.status);
  return schema.parse(await response.json());
}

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
  const news = await read('/api/v1/news?' + params, newsListSchema);
  if (!news) throw new Error('The news listing is unavailable');
  // Older API instances return ranked pages and ignore the new query parameters.
  if (q) news.articles = news.articles.filter(article => article.title.includes(q));
  if (sort === 'latest') news.articles.sort((a, b) => b.publishedDate.localeCompare(a.publishedDate));
  return { ...news, offset };
}

export function fetchArticle(id: string) {
  return read('/api/v1/news/' + encodeURIComponent(id), articleSchema);
}
