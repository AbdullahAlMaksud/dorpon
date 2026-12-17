import type { Types } from 'mongoose';
import type { Category, OriginalSource, CoverImage, ArticleBlock } from '@dorpon/shared';
import { approvedNewsSource, newsSources, articleContentVersion, dailyLongTarget, longArticleWords } from '@dorpon/shared';
import type { PipelineProgress, PipelineResult, PipelineMode } from '@dorpon/shared';
import type { AppEnv } from '../config/env.js';
import { AppError } from '../middleware/error.middleware.js';
import { ArticleModel } from '../models/article.model.js';
import { createGemini } from './gemini.service.js';
import type { GroupingEvidence } from './gemini.service.js';
import { dailyCounts, limits, publish, reserveGeminiRequest, shortSlots } from './publication.service.js';
import { featuresForToday, reviewedFeature, type Feature } from './features.service.js';
import { collectFeatures, wordCount } from './publisher-features.js';
import { createPipelineRunner } from './pipeline-job.service.js';
import { addPopularityRanks, scrapeRecentArticles } from './scraper.service.js';
import type { ScrapedArticle } from './scraper.service.js';
import { readArticlePage } from './article-content.service.js';

type StoredStory = {
  _id: Types.ObjectId;
  evidenceTitle: string;
  evidenceSnippet: string;
  originalSources: OriginalSource[];
  publishedDate: Date;
  translation?: string[];
  translatedSource?: OriginalSource;
  title?: string;
  coverImages?: CoverImage[];
  body?: ArticleBlock[];
  translationVersion?: number;
};

type Evidence = (ScrapedArticle & { kind: 'fresh' }) | (StoredStory & { kind: 'stored' });
type SelectedStory = {
  fresh: ScrapedArticle[];
  stored: StoredStory | undefined;
  originalSources: OriginalSource[];
  sourceCount: number;
  publishedDate: Date;
};
type Gemini = ReturnType<typeof createGemini>;
const RECONCILE_WINDOW = 3 * 24 * 60 * 60 * 1000;
const MAX_GROUPING_INPUTS = 200;

function isProviderUnavailable(error: unknown) {
  return error instanceof AppError && ['AI_LOCAL_BUDGET', 'AI_QUOTA_EXHAUSTED', 'AI_ACCESS_DENIED', 'AI_RATE_LIMITED'].includes(error.code);
}

function groupingEvidence(item: Evidence): GroupingEvidence {
  return {
    title: item.kind === 'fresh' ? item.title : item.evidenceTitle,
    snippet: item.kind === 'fresh' ? item.snippet : item.evidenceSnippet,
    date: item.publishedDate.toISOString(),
  };
}

function batches<T>(items: T[], size: number) {
  const result: T[][] = [];
  for (let offset = 0; offset < items.length; offset += size) {
    result.push(items.slice(offset, offset + size));
  }
  return result;
}

async function clusterEvidence(evidence: Evidence[], ai: Gemini, signal: AbortSignal) {
  const parents = evidence.map((_, index) => index);
  function root(index: number) {
    let parent = parents[index] ?? index;
    while (parent !== index) {
      index = parent;
      parent = parents[index] ?? index;
    }
    return index;
  }

  async function mergeGroups(indices: number[]) {
    const groups = await ai.group(indices.map((index) => groupingEvidence(evidence[index]!)), signal);
    for (const [first, ...rest] of groups) {
      if (first === undefined) continue;
      const target = root(indices[first]!);
      for (const member of rest) parents[root(indices[member]!)] = target;
    }
  }

  const storedUrls = new Map<string, number>();
  for (const [index, item] of evidence.entries()) {
    if (item.kind === 'stored') {
      for (const source of item.originalSources) storedUrls.set(source.url, index);
    }
  }
  for (const [index, item] of evidence.entries()) {
    if (item.kind === 'fresh') {
      const stored = storedUrls.get(item.url);
      if (stored !== undefined) parents[index] = stored;
    }
  }

  const indices = evidence.map((_, index) => index);
  if (indices.length <= MAX_GROUPING_INPUTS) {
    await mergeGroups(indices);
  } else {
    const size = MAX_GROUPING_INPUTS / 2;
    for (const batch of batches(indices, size)) await mergeGroups(batch);
    const representatives = [...new Set(indices.map(root))];
    const blocks = batches(representatives, size);
    for (const [index, block] of blocks.entries()) {
      for (const other of blocks.slice(index + 1)) {
        await mergeGroups([...block, ...other]);
      }
    }
  }

  const groups = new Map<number, Evidence[]>();
  for (const [index, item] of evidence.entries()) {
    const key = root(index);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  return { groups: [...groups.values()], storedUrls };
}

function rankGroups(groups: Evidence[][], storedUrls: Map<string, number>, topLimit: number): SelectedStory[] {
  return groups.flatMap((group) => {
    const fresh = group.filter((item) => item.kind === 'fresh');
    if (fresh.length === 0) return [];
    const stored = group.filter((item) => item.kind === 'stored').sort((a, b) =>
      a.publishedDate.getTime() - b.publishedDate.getTime() ||
      a._id.toString().localeCompare(b._id.toString()),
    )[0];

    // Existing articles keep their public IDs and their previously published links.
    const sources = new Map(stored?.originalSources.filter((source) => approvedNewsSource(source.url)).map((source) => [source.url, source]));
    for (const item of fresh) {
      if (!storedUrls.has(item.url)) sources.set(item.url, { name: item.name, url: item.url });
    }
    const originalSources = [...sources.values()].sort((a, b) => a.name.localeCompare(b.name) || a.url.localeCompare(b.url));
    const sourceCount = new Set(originalSources.map(({ url }) => approvedNewsSource(url)?.domain).filter(Boolean)).size;
    if (new Set(fresh.map(({ url }) => approvedNewsSource(url)?.domain).filter(Boolean)).size < 2) return [];
    if (stored?.translationVersion === articleContentVersion && stored.body?.length && approvedNewsSource(stored.translatedSource?.url ?? '') && originalSources.length === stored.originalSources.length) return [];
    const publishedDate = new Date(Math.max(stored?.publishedDate.getTime() ?? 0, ...fresh.map((item) => item.publishedDate.getTime())));
    return [{ fresh, stored, originalSources, sourceCount, publishedDate }];
  }).sort((a, b) =>
    Number(Boolean(a.stored)) - Number(Boolean(b.stored)) ||
    b.sourceCount - a.sourceCount ||
    b.publishedDate.getTime() - a.publishedDate.getTime() ||
    a.fresh[0]!.url.localeCompare(b.fresh[0]!.url),
  ).slice(0, topLimit);
}

function rankScienceAlternatives(groups: ScrapedArticle[][], limit: number): SelectedStory[] {
  const priority = (a: ScrapedArticle, b: ScrapedArticle) =>
    Number(!!b.discovery) - Number(!!a.discovery) ||
    (b.views ?? 0) - (a.views ?? 0) ||
    (a.popularityRank ?? Infinity) - (b.popularityRank ?? Infinity) ||
    +b.publishedDate - +a.publishedDate || a.url.localeCompare(b.url);
  return groups.flatMap(group => {
    const article = group.filter(item => item.discovery || item.views || item.popularityRank).sort(priority)[0];
    if (!article) return [];
    return [{
      fresh: [article], stored: undefined, originalSources: [{ name: article.name, url: article.url }],
      sourceCount: 1, publishedDate: article.publishedDate,
    }];
  }).sort((a, b) => priority(a.fresh[0]!, b.fresh[0]!)).slice(0, limit);
}

type CategorizedStory = SelectedStory & { category: Category };

// Input order already reflects editorial importance. Preserve that order within each length band.
export function byLength<T extends { sourceWords: number }>(items: T[], longPublished: number) {
  const long = items.filter(item => item.sourceWords >= longArticleWords);
  const priority = long.splice(0, Math.max(0, dailyLongTarget - longPublished));
  return [...priority, ...items.filter(item => item.sourceWords <= 700),
    ...items.filter(item => item.sourceWords > 700 && item.sourceWords < longArticleWords), ...long];
}

export async function selectDailyStories(ranked: CategorizedStory[], alternatives: ScrapedArticle[][], limit: number, signal: AbortSignal) {
  ranked.sort((a, b) => Number(Boolean(a.stored)) - Number(Boolean(b.stored)) ||
    b.sourceCount - a.sourceCount || +b.publishedDate - +a.publishedDate);
  const fresh = ranked.filter(story => !story.stored);
  if (fresh.length >= limit || !alternatives.length) return ranked.slice(0, limit);
  await addPopularityRanks(alternatives.flat(), signal);
  const fallback = rankScienceAlternatives(alternatives, limit - fresh.length);
  return [...fresh, ...fallback.map(story => ({ ...story, category: 'science' as const })), ...ranked.filter(story => story.stored)].slice(0, limit);
}

export function createNewsPipeline(env: AppEnv) {
  const ai = createGemini(env, fetch, reserveGeminiRequest);

  async function latestCandidates(articles: ScrapedArticle[], category: Category) {
    const latest = newsSources.filter((source) => source.category === category).flatMap((source) => {
      const article = articles.filter(({ url }) => approvedNewsSource(url)?.domain === source.domain)
        .sort((a, b) => b.publishedDate.getTime() - a.publishedDate.getTime() || a.url.localeCompare(b.url))[0];
      return article ? [article] : [];
    });
    const stored = await ArticleModel.find({
      category, 'originalSources.url': { $in: latest.map(({ url }) => url) },
    }).select('_id title originalSources publishedDate evidenceTitle evidenceSnippet translation translatedSource coverImages body translationVersion').lean<StoredStory[]>();
    return latest.map((article) => {
      const existing = stored.find(({ originalSources }) => originalSources.some(source => source.url === article.url));
      const originalSources = existing?.originalSources.filter(({ url }) => approvedNewsSource(url)) ??
        [{ name: article.name, url: article.url }];
      return {
        fresh: [article], stored: existing, originalSources,
        sourceCount: new Set(originalSources.map(({ url }) => approvedNewsSource(url)?.domain)).size,
        publishedDate: article.publishedDate,
      };
    });
  }

  async function execute(signal: AbortSignal, report: (progress: PipelineProgress) => Promise<void>, mode: PipelineMode) {
    const now = new Date();
    const counts = await dailyCounts(now);
    const scienceLimit = Math.min(env.PIPELINE_TOP_LIMIT, Math.max(0, limits.science - counts.science));
    const featureLimit = Math.max(0, limits.facts - counts.facts);
    const result: PipelineResult = {
      scrapedArticles: 0,
      activeSources: 0,
      failedSources: [],
      selectedStories: 0,
      savedArticles: 0,
      insertedArticles: 0,
      updatedArticles: 0,
      unchangedArticles: 0,
      failedStories: 0,
      excludedArticles: 0,
      articleIds: [],
      unavailableSources: [],
    };

    let featuresSaved = 0;
    async function tryFeature(feature: Feature, sourceWords: number) {
      if (sourceWords < longArticleWords && !shortSlots(counts)) return;
      result.selectedStories++;
      await report({ stage: 'scraping', total: result.selectedStories });
      try {
        const translated = reviewedFeature(feature) ?? await ai.translateArticle(feature.title, feature.body ??
          feature.paragraphs.map(text => ({ type: 'paragraph', content: [{ text, marks: [] }] })), signal, feature.coverImages);
        signal.throwIfAborted();
        const created = await publish('facts', {
          ...translated, sourceWords, summary: translated.translation.slice(0, 3),
          ...(feature.image ? { coverImages: [{ src: feature.image, alt: translated.title, credit: feature.credit ?? 'The Metropolitan Museum of Art, CC0' }] } : {}),
          ...(feature.sources.length === 1 ? { translatedSource: feature.sources[0] } : {}),
          featureKey: feature.key, selectionMode: 'feature', sourceCount: feature.sources.length,
          originalSources: feature.sources, evidenceTitle: feature.title, evidenceSnippet: feature.paragraphs[0],
        });
        if (created) {
          featuresSaved++;
          counts.facts++;
          if (sourceWords >= longArticleWords) counts.long++;
          result.articleIds.push(created._id.toString());
          result.insertedArticles++;
          result.savedArticles++;
        } else result.unchangedArticles++;
      } catch (error) {
        signal.throwIfAborted();
        if (isProviderUnavailable(error)) throw error;
        result.failedStories++;
        console.warn('Feature skipped', { key: feature.key, reason: error instanceof Error ? error.name : 'Unknown' });
      }
      await report({ processed: result.savedArticles + result.failedStories + result.unchangedArticles,
        saved: result.savedArticles, articleIds: [...result.articleIds] });
    }
    if (featureLimit) {
      const { features, active, failed } = await collectFeatures(now, signal);
      result.scrapedArticles += features.length;
      result.activeSources += active;
      result.failedSources.push(...failed);
      if (features.length) {
        const ids = await ai.selectArticles('facts', features.map(item => ({
          title: item.title, snippet: item.paragraphs.join(' ').slice(0, 500), date: '',
        })), signal).catch(error => {
          signal.throwIfAborted();
          if (isProviderUnavailable(error)) throw error;
          console.warn('Feature ranking unavailable');
          return [];
        });
        result.excludedArticles += features.length - ids.length;
        const queue = ids.map(id => features[id]!);
        for (let attempt = 0; attempt < featureLimit + 3 && featuresSaved < featureLimit; attempt++) {
          const item = byLength(queue, counts.long)[0];
          if (!item || (item.sourceWords < longArticleWords && !shortSlots(counts))) break;
          queue.splice(queue.indexOf(item), 1);
          await tryFeature({ ...item, key: 'article:' + item.source.url, sources: [item.source] }, item.sourceWords);
        }
      }
      const remaining = Math.min(featureLimit - featuresSaved, shortSlots(counts));
      for (const item of await featuresForToday(now, remaining, signal)) {
        await tryFeature(item, item.paragraphs.join(' ').split(/\s+/).length);
      }
    }
    if (!scienceLimit) return result;
    await report({ stage: 'scraping' });
    const scrape = await scrapeRecentArticles(now, signal, mode === 'latest').catch(error => {
      if (!(error instanceof AppError && error.code === 'FEEDS_UNAVAILABLE' && result.savedArticles)) throw error;
      return { articles: [], failedSources: newsSources.map(source => source.name), activeSources: 0 };
    });
    result.scrapedArticles += scrape.articles.length;
    result.activeSources += scrape.activeSources;
    result.failedSources.push(...scrape.failedSources);
    if (scrape.articles.length === 0) {
      result.unavailableSources = newsSources.map(({ name }) => name);
      return result;
    }

    const selected = new Map<Category, ScrapedArticle[]>();
    await report({ stage: 'filtering' });
    for (const category of new Set(newsSources.map(source => source.category))) {
      const candidates = newsSources.filter(source => source.category === category).flatMap(source =>
        scrape.articles.filter(item => approvedNewsSource(item.url)?.domain === source.domain)
          .sort((a, b) => +b.publishedDate - +a.publishedDate).slice(0, 28));
      const articles: ScrapedArticle[] = [];
      for (const batch of batches(candidates, 60)) {
        const evidence = batch.map((item) => ({
          title: item.title.slice(0, 300), snippet: item.snippet.slice(0, 360), date: item.publishedDate.toISOString(),
        }));
        if (category === 'science') {
          const classified = await ai.classifyScience(evidence, signal);
          articles.push(...classified.map(({ id, topic, discovery }) => ({ ...batch[id]!, topic, discovery })));
        } else {
          const ids = await ai.selectArticles(category, evidence, signal);
          articles.push(...ids.map((id) => batch[id]!));
        }
      }
      result.excludedArticles += candidates.length - articles.length;
      if (articles.length) selected.set(category, articles);
    }
    if (!selected.size) {
      result.unavailableSources = newsSources.map(({ name }) => name);
      return result;
    }

    // Reconcile and group only within each section, then apply the run-wide limit.
    let ranked: CategorizedStory[] = [];
    const alternatives: ScrapedArticle[][] = [];
    if (mode !== 'latest') await report({ stage: 'grouping' });
    for (const [category, articles] of selected) {
      if (mode === 'latest') {
        const latest = await latestCandidates(articles, category);
        ranked.push(...latest.map((story) => ({ ...story, category })));
        continue;
      }
      const existing = await ArticleModel.find({
        category,
        $or: [
          { publishedDate: { $gte: new Date(now.getTime() - RECONCILE_WINDOW) } },
          { 'originalSources.url': { $in: articles.map(({ url }) => url) } },
        ],
      }).select('_id originalSources publishedDate evidenceTitle evidenceSnippet translation translatedSource coverImages body translationVersion').lean<StoredStory[]>();
      const evidence: Evidence[] = [
        ...existing.map((item) => ({ ...item, kind: 'stored' as const })),
        ...articles.map((item) => ({ ...item, kind: 'fresh' as const })),
      ];
      const { groups, storedUrls } = await clusterEvidence(evidence, ai, signal);
      ranked.push(...rankGroups(groups, storedUrls, scienceLimit + 4).map((story) => ({ ...story, category })));
      if (category === 'science') {
        for (const group of groups) {
          // Never republish a known event or one of its other coverage links.
          if (group.some(item => item.kind === 'stored')) continue;
          const fresh = group.filter(item => item.kind === 'fresh');
          if (new Set(fresh.map(item => approvedNewsSource(item.url)?.domain)).size === 1) alternatives.push(fresh);
        }
      }
    }
    if (mode === 'latest') {
      result.unavailableSources = newsSources.filter((source) => !ranked.some(({ fresh }) =>
        approvedNewsSource(fresh[0]!.url)?.domain === source.domain,
      )).map(({ name }) => name);
    } else {
      ranked = await selectDailyStories(ranked, alternatives, scienceLimit + 4, signal);
    }
    if (mode === 'latest') ranked = ranked.filter(story => !story.stored).sort((a,b) => +b.publishedDate - +a.publishedDate);

    // Measure full articles before spending translation requests. Keep the fetched body for translation.
    async function prepare(story: CategorizedStory, candidates: ScrapedArticle[]) {
      const existing = story.stored;
      for (const [index, representative] of candidates.entries()) {
        const remaining = candidates.slice(index + 1);
        if (existing?.translationVersion === articleContentVersion && existing.body?.length && approvedNewsSource(existing.translatedSource?.url ?? '')) {
          return { story, representative, remaining, sourceWords: 0, cached: {
            translation: existing.translation ?? [], body: existing.body, translationVersion: articleContentVersion,
            translatedSource: existing.translatedSource, coverImages: existing.coverImages,
          } };
        }
        try {
          const page = await readArticlePage(representative.url, signal);
          return { story, representative, remaining, sourceWords: wordCount(page.body), page };
        } catch {
          signal.throwIfAborted();
          if (mode === 'latest') result.unavailableSources.push(representative.name);
        }
      }
    }
    const ready: NonNullable<Awaited<ReturnType<typeof prepare>>>[] = [];
    for (const batch of batches(ranked, 3)) {
      const pages = await Promise.all(batch.map(story =>
        prepare(story, [...story.fresh].sort((a, b) => b.snippet.length - a.snippet.length))));
      for (const page of pages) if (page) ready.push(page);
    }
    let scienceSaved = 0;
    while (ready.length && scienceSaved < scienceLimit) {
      const fresh = ready.filter(task => !task.story.stored);
      const next = byLength(fresh, counts.long).find(task => task.sourceWords >= longArticleWords || shortSlots(counts))
        ?? ready.find(task => task.story.stored);
      if (!next) break;
      ready.splice(ready.indexOf(next), 1);
      const { representative, story, page, cached, sourceWords } = next;
      const { category, stored, originalSources, sourceCount, publishedDate } = story;
      result.selectedStories++;
      await report({ stage: 'translating', total: result.selectedStories });
      try {
        const translated = cached ?? {
          ...await ai.translateArticle(representative.title, page.body, signal, page.coverImages),
          translatedSource: { name: representative.name, url: representative.url },
        };
        signal.throwIfAborted();

        const update = {
          ...translated,
          summary: translated.translation.slice(0, 3),
          category,
          topic: representative.topic,
          selectionMode: sourceCount === 1 && mode === 'trending' ? (representative.discovery ? 'discovery' : 'popular') : mode,
          originalSources,
          sourceCount,
          publishedDate,
          evidenceTitle: representative.title,
          evidenceSnippet: representative.snippet,
        } as const;
        if (stored) {
          await ArticleModel.updateOne({ _id: stored._id }, { $set: update }, { runValidators: true });
          result.articleIds.push(stored._id.toString());
          result.updatedArticles++;
        } else {
          const created = await publish('science', { ...update, sourceWords });
          if (!created) {
            result.unchangedArticles++;
            await report({ processed: result.selectedStories });
            continue;
          }
          counts.science++;
          if (sourceWords >= longArticleWords) counts.long++;
          if (sourceCount === 1 && mode === 'trending') result.singleSourceStories = (result.singleSourceStories ?? 0) + 1;
          result.articleIds.push(created._id.toString());
          result.insertedArticles++;
        }
        scienceSaved++;
        result.savedArticles++;
      } catch (error) {
        if (isProviderUnavailable(error)) throw error;
        signal.throwIfAborted();
        if (next.remaining.length) {
          const alternate = await prepare(story, next.remaining);
          if (alternate) ready.push(alternate);
        }
        console.error('Could not publish a selected story', {
          source: representative.name, errorType: error instanceof AppError ? error.code : error instanceof Error ? error.name : 'Unknown',
        });
        result.failedStories++;
        if (mode === 'latest') result.unavailableSources.push(representative.name);
      }
      await report({
        processed: result.articleIds.length + result.failedStories + result.unchangedArticles,
        saved: result.articleIds.length,
        articleIds: [...result.articleIds],
      });
      signal.throwIfAborted();
    }

    if (result.failedStories === result.selectedStories && result.selectedStories > 0) {
      throw new AppError(502, 'NO_STORIES_PUBLISHED', 'বাছাই করা প্রতিবেদনগুলোর পূর্ণ লেখা সংগ্রহ বা অনুবাদ করা যায়নি।');
    }
    return result;
  }

  return createPipelineRunner(env, execute);
}

export type NewsPipeline = ReturnType<typeof createNewsPipeline>;
