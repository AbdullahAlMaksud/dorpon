import test from 'node:test';
import assert from 'node:assert/strict';
import { activeCategories, isApprovedFetchUrl, newsQuerySchema } from '@dorpon/shared';
import { ArticleModel } from '../models/article.model.js';
import { newsRoutes } from '../routes/news.route.js';
import { edition, nextSlot, providerReset, publish, shortSlots } from './publication.service.js';
import { byLength } from './ai-pipeline.service.js';
import { discoverFeatures, isPublisherArticle, publisherPattern, readFeature } from './publisher-features.js';
import { findArticle } from './news.service.js';
import { editorial, museumFeature, reviewedFeature } from './features.service.js';

test('Dhaka midnight resets the two independent limits without moving source dates', () => {
  const late = new Date('2026-12-16T17:59:59.999Z');
  const early = new Date(+late + 1);
  assert.equal(edition(late).day, '2026-12-16');
  assert.equal(+edition(late).end, +early);
  assert.equal(edition(early).day, '2026-12-17');
  assert.equal(nextSlot('science', 3, late)?.editionSlot, 4);
  assert.equal(nextSlot('science', 4, late), null);
  assert.equal(nextSlot('facts', 1, late)?.editionSlot, 2);
  assert.equal(nextSlot('facts', 3, late)?.editionSlot, 4);
  assert.equal(nextSlot('facts', 4, late), null);
  assert.equal(nextSlot('facts', 0, early)?.editionSlot, 1);
});

test('long articles have two places per day and short stories retain importance order', () => {
  const items = [690, 1199, 1200, 340, 1500, 700, 2000].map(sourceWords => ({ sourceWords }));
  const order = (long: number) => byLength(items, long).map(item => item.sourceWords);
  assert.deepEqual(order(0), [1200, 1500, 690, 340, 700, 1199, 2000]);
  assert.deepEqual(order(1), [1200, 690, 340, 700, 1199, 1500, 2000]);
  assert.deepEqual(order(2), [690, 340, 700, 1199, 1200, 1500, 2000]);
  assert.equal(shortSlots({ science: 4, facts: 2, long: 0 }), 0);
  assert.equal(shortSlots({ science: 2, facts: 4, long: 1 }), 1);
  assert.equal(shortSlots({ science: 4, facts: 2, long: 2 }), 2);
});

test('publishing rechecks the remaining long places across sections after a partial run', async t => {
  t.mock.method(ArticleModel, 'aggregate', async () => [
    { _id: 'science', count: 4, long: 1 }, { _id: 'facts', count: 3, long: 0 },
  ]);
  const create = t.mock.method(ArticleModel, 'create', async (row: unknown) => row);
  assert.equal(await publish('facts', { sourceWords: 1199 }), null);
  assert.equal(create.mock.callCount(), 0);
  assert.equal((await publish('facts', { sourceWords: 1200 }))?.editionSlot, 4);
  assert.equal(create.mock.callCount(), 1);
});

test('publisher indexes stay separate from RSS, filter links and deduplicate the sitemap', async () => {
  const pages: Record<string, string> = {
    'https://www.rd.com/': '<a href="/article/moon/?ref=home"></a><a href="/list/facts/"></a>',
    'https://kids.nationalgeographic.com/history': '<a href="/history/article/aztecs"></a><a href="/games/article/quiz"></a>',
    'https://www.ripleys.com/stories': '<a href="/stories/odd"></a>',
    'https://www.ripleys.com/sitemap.xml': '<urlset><loc>https://www.ripleys.com/stories/odd</loc><loc>https://www.ripleys.com/stories/rare</loc></urlset>',
    'https://www.thoughtco.com/': '<a href="/topic-4132465"></a><a class="mntl-document-card" href="/volcanoes-1234567"></a>',
    'https://www.people.inc/brands': '<a href="https://tripsavvy.com"></a><a href="https://example.com"></a>',
    'https://www.tripsavvy.com/': '<a href="/islands-1234567"></a>',
    'https://www.lifewire.com/': '<a href="/history-of-computers-12345678"></a>',
  };
  const requested: string[] = [];
  const sources = await discoverFeatures(new AbortController().signal, async (url, _, allowed) => {
    requested.push(url);
    assert.ok(allowed && allowed(url));
    assert.ok(!allowed('https://example.com/'));
    return { url: new URL(url), html: pages[url]! };
  });
  assert.deepEqual(requested.sort(), Object.keys(pages).sort());
  const urls = sources.flatMap(source => source.urls);
  assert.equal(urls.length, 8);
  assert.equal(new Set(urls).size, 8);
  for (const url of urls) {
    assert.ok(isPublisherArticle(url) && new RegExp(publisherPattern, 'i').test(url));
    assert.ok(!isApprovedFetchUrl(url));
    assert.doesNotMatch(url, /games|topic-|ref=/);
  }
  for (const url of ['https://www.rd.com.evil.com/article/a', 'https://www.people.inc/brands', 'https://www.ripleys.com/stories/authors/1']) {
    assert.equal(isPublisherArticle(url), false);
    assert.equal(new RegExp(publisherPattern, 'i').test(url), false);
  }
});

test('feature extraction measures the article alone and respects access restrictions', async () => {
  const url = 'https://kids.nationalgeographic.com/history/article/aztecs';
  const html = '<h1>History</h1><article><div class="Article__Content"><p>' + 'history '.repeat(1200) +
    '</p></div><p>' + 'recommendations '.repeat(100) + '</p></article>';
  const read = (extra: string) => readFeature(url, new AbortController().signal, async (_, __, allowed) => {
    assert.ok(allowed && allowed(url));
    assert.ok(!allowed('https://www.rd.com/article/other'));
    return { url: new URL(url), html: html + extra };
  });
  assert.equal((await read('')).sourceWords, 1200);
  await assert.rejects(read('<script type="application/ld+json">{"isAccessibleForFree":false}</script>'), /publisher access/);
});

test('a translated feature needs a matching approved original, while editorial features need two references', async t => {
  const id = '0123456789abcdef01234567';
  const source = { name: 'ThoughtCo', url: 'https://www.thoughtco.com/history-1234567' };
  const row = { _id: id, category: 'facts', selectionMode: 'feature', featureKey: 'one', publishedDate: new Date(),
    title: 'ইতিহাসের নানা অজানা কথা', translation: ['ইতিহাস'], summary: ['ইতিহাস'],
    originalSources: [source], translatedSource: { ...source } as typeof source | undefined };
  t.mock.method(ArticleModel, 'findById', () => ({ lean: async () => row }));
  assert.equal((await findArticle(id)).sourceCount, 1);
  row.translatedSource = { ...source, url: 'https://www.thoughtco.com/other-1234567' };
  await assert.rejects(findArticle(id), /Article not found/);
  row.translatedSource = undefined;
  row.originalSources = editorial[0]!.sources.slice(0, 1);
  await assert.rejects(findArticle(id), /Article not found/);
  row.originalSources = editorial[0]!.sources;
  assert.equal((await findArticle(id)).sourceCount, 2);
});

test('Gemini resets at Pacific midnight including daylight saving changes', () => {
  for (const [input, reset] of [
    ['2026-12-16T07:59Z', '2026-12-16T08:00Z'],
    ['2026-07-21T20:00Z', '2026-07-22T07:00Z'],
    ['2026-03-08T08:01Z', '2026-03-09T07:00Z'],
    ['2026-11-01T07:01Z', '2026-11-02T08:00Z'],
  ] as const) assert.equal(providerReset(Date.parse(input)), Date.parse(reset));
});

test('facts appear in the reader without expanding the RSS fetch allowlist', () => {
  assert.deepEqual(activeCategories, ['science', 'facts']);
  assert.equal(newsQuerySchema.parse({ category: 'facts' }).category, 'facts');
  assert.equal(new Set(editorial.map(item => item.key)).size, editorial.length);
  for (const item of editorial) {
    assert.equal(new Set(item.sources.map(source => new URL(source.url).hostname)).size, 2);
    assert.ok(item.sources.every(source => !isApprovedFetchUrl(source.url)));
    const reviewed = reviewedFeature(item);
    if (reviewed) {
      assert.equal(reviewed.body.length, item.paragraphs.length);
      assert.ok(!reviewed.title.includes('—'));
    }
  }
});

test('museum material must be public domain with two matching identifiers', () => {
  const object = { objectID: 123, isPublicDomain: true, accessionNumber: 'abc',
    title: 'Map of a city', objectDate: '1900', medium: 'ink', objectName: 'Map',
    department: 'Prints', culture: '', artistDisplayName: '', dimensions: '',
    objectWikidata_URL: 'https://www.wikidata.org/wiki/Q45',
    primaryImageSmall: 'https://images.metmuseum.org/map.jpg' };
  const value = (s: string) => [{ mainsnak: { datavalue: { value: s } } }];
  const entity = { id: 'Q45', claims: { P3634: value('123'), P217: value('abc') } };
  assert.equal(museumFeature(object, entity)?.key, 'met-123');
  assert.equal(museumFeature({ ...object, objectID: 456 }, entity), undefined);
  assert.equal(museumFeature({ ...object, accessionNumber: 'def' }, entity), undefined);
  assert.throws(() => museumFeature({ ...object, isPublicDomain: false }, entity));
  assert.throws(() => museumFeature({ ...object, primaryImageSmall: 'https://example.com/' }, entity));
});

test('news pagination supports the front page boundary and retains normal page offsets', async t => {
  const offsets: number[] = [];
  t.mock.method(ArticleModel, 'aggregate', async (pipeline: { $skip?: number; $limit?: number }[]) => {
    offsets.push(pipeline.find(step => step.$skip !== undefined)!.$skip!);
    assert.equal(pipeline.find(step => step.$limit)!.$limit, 13);
    return [];
  });
  for (const query of ['page=2&offset=13', 'page=3&offset=25', 'page=2', 'page=3&category=science']) {
    const response = await newsRoutes.request('/?limit=12&' + query);
    assert.equal(response.status, 200);
  }
  assert.deepEqual(offsets, [13, 25, 12, 24]);
  for (const offset of [-1, 1.5, 50001]) assert.equal(newsQuerySchema.safeParse({ offset }).success, false);
});
