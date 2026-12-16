import assert from 'node:assert/strict';
import test from 'node:test';
import { newsQuerySchema } from '@dorpon/shared';
import { archiveTopic } from '../migrations/science-topics.js';
import { selectDailyStories } from './ai-pipeline.service.js';
import { popularLinks, publishedViews, type ScrapedArticle } from './scraper.service.js';

const signal = new AbortController().signal;
function item(title: string, extra: Partial<ScrapedArticle> = {}): ScrapedArticle {
  return {
    title, snippet: '', publishedDate: new Date('2026-12-15T12:00Z'), name: 'ScienceAlert',
    url: 'https://www.sciencealert.com/' + title, ...extra,
  };
}

test('new multi-publisher reporting takes precedence even over a popular discovery', async () => {
  const fresh = [item('one'), item('two', { name: 'Live Science', url: 'https://www.livescience.com/two' })];
  const ranked = await selectDailyStories([{
    category: 'science', sourceCount: 2, fresh, stored: undefined, publishedDate: fresh[0]!.publishedDate,
    originalSources: fresh.map(({ name, url }) => ({ name, url })),
  }], [[item('other', { discovery: true, views: 9000 })]], 4, signal);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[1]?.sourceCount, 1);
  assert.equal(ranked[0]?.sourceCount, 2);
});

test('when no new event matches, prefer discoveries, then reported views, then chart position', async () => {
  const ranked = await selectDailyStories([], [
    [item('unranked')], [item('third', { popularityRank: 3 })], [item('first', { popularityRank: 1 })],
    [item('finding', { discovery: true })], [item('some', { views: 15 }), item('more', { views: 72 })],
    [item('most', { views: 500 })],
  ], 4, signal);
  assert.deepEqual(ranked.map(story => story.fresh[0]?.title), ['finding', 'most', 'more', 'first']);
  assert.ok(ranked.every(story => story.sourceCount === 1 && story.originalSources.length === 1));
  assert.deepEqual(await selectDailyStories([], [[item('unranked')]], 4, signal), []);
});

test('publisher chart order is independent of share counts and ignores unrelated links', () => {
  const links = popularLinks(['https://example.org/x', '/news/a.html?utm_source=test', '/news/b.html']
    .map((url, index) => '<article class="sorted-article"><h3><a class="news-link" href="' + url +
      '">Title</a></h3><span aria-label="Shares">' + index + '</span></article>').join(''));
  assert.deepEqual([...links], [['https://phys.org/news/a.html', 1], ['https://phys.org/news/b.html', 2]]);
  assert.equal(publishedViews('1,204'), 1204);
  for (const invalid of ['24 comments', '-1', '0', '1.2', '2,12', undefined]) assert.equal(publishedViews(invalid), undefined);
});

test('topics are validated and older source headlines can be classified without another AI call', () => {
  for (const [title, topic] of Object.entries({
    'Quantum spin': 'physics', 'A catalyst for this reaction': 'chemistry', 'New species': 'biology',
    'Proof of the theorem': 'mathematics', 'A distant galaxy': 'space', 'Unknown subject': 'other',
  })) {
    assert.equal(archiveTopic(title), topic);
    assert.equal(newsQuerySchema.parse({ topic }).topic, topic);
  }
  assert.equal(archiveTopic('A warming planet', 'বৈশ্বিক উষ্ণতা বৃদ্ধি'), 'earth');
  assert.equal(archiveTopic('Transparent glass', 'পদার্থবিজ্ঞানের দৃষ্টিতে এর কারণ কী?'), 'physics');
  assert.equal(newsQuerySchema.safeParse({ topic: 'invalid' }).success, false);
});
