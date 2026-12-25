import { newsSources } from '@dorpon/shared';
import { randomBytes } from 'node:crypto';
import { pool } from '../config/db.js';

export async function seedDefaultSources() {
  const feeds = newsSources.map(({ name, url }) => ({ _id: randomBytes(12).toString('hex'), name, url }));
  await pool.query(`WITH feeds AS (SELECT * FROM jsonb_to_recordset($1) AS f(_id text,name text,url text)),
    disabled AS (UPDATE sources SET "isActive"=false,"updatedAt"=now()
      WHERE "isActive" AND url NOT IN (SELECT url FROM feeds))
    INSERT INTO sources (_id,name,url) SELECT * FROM feeds
    ON CONFLICT (url) DO UPDATE SET name=excluded.name WHERE sources.name<>excluded.name`, [JSON.stringify(feeds)]);
}
