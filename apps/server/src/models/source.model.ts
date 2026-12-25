import { randomBytes } from 'node:crypto';
import { pool, rows } from '../config/db.js';

export const SourceModel = {
  async create(input: { name: string; url: string; isActive: boolean }) {
    const id = randomBytes(12).toString('hex');
    await pool.query('INSERT INTO sources (_id,name,url,"isActive") VALUES ($1,$2,$3,$4)', [id,input.name,input.url,input.isActive]);
    return { id, ...input };
  },
  active(urls: string[]) {
    return rows<{name: string; url: string}>('SELECT name,url FROM sources WHERE "isActive" AND url=ANY($1) ORDER BY _id', [urls]);
  },
};
