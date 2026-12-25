import { db } from '../config/db.js';
import { activeCategories, articlePreviewSchema, articleSchema, newsListSchema, newsSources, approvedNewsSource } from '@dorpon/shared';
import type { NewsQuery, OriginalSource, CoverImage, ArticleBlock } from '@dorpon/shared';
import { ArticleModel } from '../models/article.model.js';
import { AppError } from '../middleware/error.middleware.js';
import { isPublisherArticle, publisherPattern } from './publisher-features.js';

export type NewsRow = {
  _id: { toString(): string };
  title: string;
  summary: string[];
  category: string;
  topic?: NewsQuery['topic'] | null;
  sourceCount: number;
  publishedDate: Date;
  updatedAt?: Date;
  originalSources: OriginalSource[];
  translation?: string[];
  translatedSource?: OriginalSource | null;
  coverImages?: CoverImage[];
  body?: ArticleBlock[];
};

const approvedArticlePattern = '^https?://(?:[a-z0-9-]+\\.)*(' +
  newsSources.map(({ domain }) => domain.replaceAll('.', '\\.')).join('|') + ')/';

const featurePattern = '^https://(about[.]usps[.]com|postalmuseum[.]si[.]edu|www[.]usgs[.]gov|doc[.]esri[.]com|www[.]metmuseum[.]org|www[.]wikidata[.]org)/';
function toPreview(article: NewsRow) {
  const paragraph = article.translation?.find((text) => /[\u0980-\u09ff]/u.test(text)) ??
    article.summary.find((text) => /[\u0980-\u09ff]/u.test(text)) ?? article.title;
  const excerpt = paragraph.length > 240
    ? paragraph.slice(0, 237).replace(/\s+\S*$/, '') + '…'
    : paragraph;

  return articlePreviewSchema.parse({
    id: article._id.toString(),
    title: article.title,
    excerpt,
    category: article.category,
    topic: article.topic ?? undefined,
    sourceCount: article.sourceCount,
    publishedDate: article.publishedDate.toISOString(),
    modifiedDate: article.updatedAt?.toISOString(),
    coverImages: article.coverImages ?? [],
  });
}

async function rankedRows({ category, topic, limit, page, offset, q, sort }: NewsQuery) {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  // Current coverage leads the feed. Older coverage remains available in the archive.
  return db.rows<NewsRow>(`
    SELECT a._id, title, summary, category, topic, "publishedDate", "updatedAt", translation,
      "translatedSource", "coverImages", body, approved.sources AS "originalSources", approved.n AS "sourceCount"
    FROM articles a
    CROSS JOIN LATERAL (
      SELECT jsonb_agg(s ORDER BY ord) AS sources, count(DISTINCT lower(matches[1]))::int AS n
      FROM jsonb_array_elements(a."originalSources") WITH ORDINALITY AS items(s,ord)
      CROSS JOIN LATERAL regexp_matches(s->>'url', CASE
        WHEN a.category='science' THEN $1
        WHEN a."translatedSource"->>'url' IS NULL THEN $2
        ELSE '^https://([^/]+)/' END, 'i') AS matches
    ) approved
    WHERE category=ANY($3) AND ($4::text IS NULL OR topic=$4)
      AND cardinality(translation)>0 AND ($5::text IS NULL OR strpos(title,$5)>0)
      AND ((category='science' AND "translatedSource"->>'url' ~* $1)
        OR (category='facts' AND "selectionMode"='feature' AND "featureKey" IS NOT NULL
          AND ("translatedSource"->>'url' IS NULL OR (
            "translatedSource"->>'url' ~* $6 AND jsonb_array_length("originalSources")=1
            AND "translatedSource"->>'url'="originalSources"->0->>'url'))))
      AND (approved.n>=2 OR (approved.n=1 AND ("selectionMode" IN ('latest','discovery','popular')
        OR (category='facts' AND "translatedSource"->>'url' IS NOT NULL))))
    ORDER BY CASE WHEN $7 THEN "publishedDate">=$8 END DESC,
      CASE WHEN $7 THEN approved.n END DESC, "publishedDate" DESC, _id DESC
    LIMIT $9 OFFSET $10`, [
    approvedArticlePattern, featurePattern, activeCategories.filter(key => !category || key === category),
    topic, q, publisherPattern, sort !== 'latest', cutoff, limit + 1, offset ?? (page - 1) * limit,
  ]);
}

export async function listNews(query: NewsQuery) {
  const { limit, page } = query;
  const rows = await rankedRows(query);
  return newsListSchema.parse({ articles: rows.slice(0, limit).map(toPreview), page, hasMore: rows.length > limit });
}

function toArticle(row: NewsRow) {
  return articleSchema.parse({
    ...toPreview(row), summary: row.summary, originalSources: row.originalSources,
    translation: row.translation ?? [], translatedSource: row.translatedSource ?? undefined,
    body: row.body ?? [],
  });
}

export async function getTrendingNews(category: NewsQuery['category'], limit: number) {
  const rows = await rankedRows({ category, limit, page: 1 });
  return { articles: rows.slice(0, limit).map(toArticle) };
}

export async function findArticle(id: string) {
  const article = await ArticleModel.findById(id);
  if (article?.category === 'facts' && article.selectionMode === 'feature' && article.featureKey) {
    if (article.translatedSource) {
      const source = article.translatedSource;
      if (!isPublisherArticle(source.url) || article.originalSources.length !== 1 || source.url !== article.originalSources[0]?.url || !article.translation?.length) {
        throw new AppError(404, 'ARTICLE_NOT_FOUND', 'Article not found');
      }
      return toArticle({ ...article, originalSources: [source], sourceCount: 1 });
    }
    const originalSources = article.originalSources.filter(({ url }) => new RegExp(featurePattern, 'i').test(url));
    const sourceCount = new Set(originalSources.map(({ url }) => new URL(url).hostname)).size;
    if (sourceCount >= 2 && article.translation?.length) return toArticle({ ...article, originalSources, sourceCount });
  }
  if (!article || article.category !== 'science' || !activeCategories.includes(article.category) || !approvedNewsSource(article.translatedSource?.url ?? '')) {
    throw new AppError(404, 'ARTICLE_NOT_FOUND', 'Article not found');
  }
  const originalSources = article.originalSources.filter(({ url }) => approvedNewsSource(url));
  const sourceCount = new Set(originalSources.map(({ url }) => approvedNewsSource(url)?.domain)).size;
  if (sourceCount < 1 || (sourceCount < 2 && !['latest', 'discovery', 'popular'].includes(article.selectionMode))) {
    throw new AppError(404, 'ARTICLE_NOT_FOUND', 'Article not found');
  }
  return toArticle({ ...article, originalSources, sourceCount });
}
