import type { PoolClient } from 'pg';
import { articleDefaults } from '../models/article.model.js';

export const collections = {
  articles: 'articles', sources: 'sources', pipelinejobs: 'pipeline_jobs',
  pipelineleases: 'pipeline_leases', geminibudgets: 'gemini_budgets',
} as const;

type Collection = keyof typeof collections;

export async function importBatch(client: PoolClient, collection: Collection, documents: Record<string, unknown>[]) {
  const table = collections[collection];
  const batch = documents.map(document => {
    const _id = String(document._id);
    const row = { ...document, _id };
    if (collection === 'pipelinejobs') return { _id, data: row };
    if (collection === 'articles') return { ...articleDefaults, ...row };
    return row;
  });
  // Only the fixed collection map supplies SQL identifiers.
  const input = `jsonb_populate_recordset(NULL::${table}, $1)`;
  const params = [JSON.stringify(batch)];
  await client.query(`INSERT INTO ${table} SELECT * FROM ${input} ON CONFLICT (_id) DO NOTHING`, params);
  const verified = await client.query(`SELECT count(*)::int AS n FROM ${input} incoming
    JOIN ${table} stored USING (_id) WHERE to_jsonb(incoming)=to_jsonb(stored)`, params);
  if (verified.rows[0].n !== batch.length) throw new Error(`Conflicting records in ${table}`);
}
