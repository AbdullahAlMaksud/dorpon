import { randomBytes } from 'node:crypto';
import { pool, rows } from '../config/db.js';
import type { NewsRow } from '../services/news.service.js';

export const articleDefaults = {
  translation: [], body: [], translationVersion: 1, coverImages: [], evidenceSnippet: '', selectionMode: 'trending',
};

export const ArticleModel = {
  async create(input: Record<string, unknown> & { createdAt: Date; editionSlot: number }) {
    const article = { ...articleDefaults, ...input, _id: randomBytes(12).toString('hex'), updatedAt: input.createdAt };
    await pool.query('INSERT INTO articles SELECT * FROM jsonb_populate_record(NULL::articles, $1)', [article]);
    return article;
  },
  async findById(id: string) {
    return (await rows<NewsRow & { selectionMode: string; featureKey?: string }>(
      'SELECT * FROM articles WHERE _id=$1', [id]))[0];
  },
  related<T extends Record<string, unknown>>(category: string, urls: string[], since?: Date) {
    return rows<T>(`SELECT * FROM articles WHERE category=$1 AND ("publishedDate" >= $3 OR EXISTS (
      SELECT FROM jsonb_array_elements("originalSources") s WHERE s->>'url'=ANY($2::text[])
    ))`, [category, urls, since]);
  },
  async update(id: string, patch: object, revision?: Date) {
    // Populate from the existing row so omitted fields (including edition metadata) survive.
    await pool.query(`UPDATE articles a SET
      (title,summary,translation,body,"translationVersion","coverImages","translatedSource",category,topic,
       "sourceCount","originalSources","publishedDate","sourceWords","evidenceTitle","evidenceSnippet","selectionMode","updatedAt") =
      (SELECT title,summary,translation,body,"translationVersion","coverImages","translatedSource",category,topic,
       "sourceCount","originalSources","publishedDate","sourceWords","evidenceTitle","evidenceSnippet","selectionMode",date_trunc('milliseconds',now())
       FROM jsonb_populate_record(a,$2) p)
      WHERE _id=$1 AND ($3::timestamptz IS NULL OR "updatedAt"=$3)`, [id, patch, revision]);
  },
};
