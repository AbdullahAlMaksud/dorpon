import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { connectDatabase, disconnectDatabase, pool, schema } from './config/db.js';
import { importBatch } from './migrations/import.js';
import { ArticleModel } from './models/article.model.js';
import { PipelineJobModel } from './models/pipeline-job.model.js';
import { listNews } from './services/news.service.js';
import { dailyCounts, reserveGeminiRequest, edition } from './services/publication.service.js';
import { withPipelineLease } from './services/pipeline-lease.service.js';
import { seedDefaultSources } from './services/default-sources.service.js';

test('PostgreSQL import, feed, edition, job, quota and lease', async t => {
  const db = new PGlite();
  t.after(async () => { await disconnectDatabase(); await db.close(); });
  t.mock.method(pg.Pool.prototype, 'query', async (sql: string, args: unknown[] = []) => {
    if (sql === schema) return db.exec(sql);
    const result = await db.query(sql, args.map(v => v === undefined ? null : v));
    return { ...result, rowCount: result.affectedRows };
  });
  await connectDatabase('postgresql://localhost/test');
  const client = pool as unknown as pg.PoolClient;
  const now = new Date();
  const source = { name: 'ThoughtCo', url: 'https://www.thoughtco.com/history-1234567' };
  const article = { _id: '0123456789abcdef01234567', category: 'facts', selectionMode: 'feature',
    featureKey: 'one', publishedDate: now, createdAt: now, updatedAt: now, sourceCount: 1,
    title: 'ইতিহাসের নানা অজানা কথা', translation: ['ইতিহাস'], summary: ['ইতিহাস'],
    evidenceTitle: 'History', originalSources: [source], translatedSource: source };
  await importBatch(client,'articles',[article]);
  await importBatch(client,'articles',[article]);
  await assert.rejects(importBatch(client,'articles',[{ ...article, title: 'changed' }]), /Conflicting/);
  await ArticleModel.update(article._id, { title: 'বাংলা ইতিহাস' }, now);
  assert.equal((await listNews({ limit: 12, page: 1, q: 'বাংলা' })).articles[0]?.id, article._id);
  assert.equal((await dailyCounts(now)).facts, 1);
  await assert.rejects(ArticleModel.create({ ...article, editionSlot: 1 }), { code: '23505' });
  const science = { name: 'ScienceAlert', url: 'https://www.sciencealert.com/news' };
  const created = await ArticleModel.create({
    ...article, category: 'science', topic: 'space', featureKey: undefined, editionSlot: 1,
    selectionMode: 'trending', translatedSource: science, sourceCount: 3,
    originalSources: [science, science, { name: 'Live Science', url: 'https://www.livescience.com/news' }],
  });
  const feed = await listNews({ limit: 10, page: 1 });
  assert.equal(feed.articles[0]?.id, created._id);
  assert.equal(feed.articles[0]?.sourceCount, 2);
  assert.equal((await ArticleModel.related('science', [science.url])).length, 1);
  await importBatch(client, 'sources', [{ _id: 'legacy', name: 'Old', url: 'https://example.org',
    isActive: true, createdAt: now, updatedAt: now }]);
  await importBatch(client, 'pipelinejobs', [{ _id: 'old', startedAt: new Date(0), stage: 'completed' }]);
  await importBatch(client, 'pipelineleases', [{ _id: 'daily-news', owner: 'old', expiresAt: new Date(0) }]);
  await seedDefaultSources();
  await seedDefaultSources();
  await PipelineJobModel.create({ _id: 'job', startedAt: now, deadlineAt: now, nextRunAt: now, mode: 'latest', stage: 'scraping' });
  await PipelineJobModel.updateOne({ _id:'job', stage: { $in:['scraping'] } }, { $set:{stage:'completed'} });
  assert.equal((await PipelineJobModel.get())?.stage, 'completed');
  await importBatch(client,'geminibudgets',[{ _id:edition(now).day, calls:49 }]);
  await reserveGeminiRequest();
  await assert.rejects(reserveGeminiRequest(), { code:'AI_LOCAL_BUDGET' });
  const signal = new AbortController().signal;
  await withPipelineLease(30,signal,async () => {
    await assert.rejects(withPipelineLease(30,signal,async () => {}), { code:'PIPELINE_RUNNING' });
  });
});
