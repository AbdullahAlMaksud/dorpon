import { MongoClient } from 'mongodb';
import { connectDatabase, disconnectDatabase, pool } from './config/db.js';
import { collections, importBatch } from './migrations/import.js';

async function migrate() {
  const { MONGODB_URI, DATABASE_URL } = process.env;
  if (!MONGODB_URI || !DATABASE_URL) throw new Error('Set MONGODB_URI and DATABASE_URL in apps/server/.env');
  const mongo = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  try {
    const source = mongo.db();
    if (!await source.collection('articles').findOne({}, { projection: { _id: 1 } })) {
      throw new Error('No articles found. Check the MongoDB database name.');
    }
    await connectDatabase(DATABASE_URL);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('LOCK TABLE articles, sources, pipeline_jobs, pipeline_leases, gemini_budgets IN SHARE ROW EXCLUSIVE MODE NOWAIT');
      for (const name of Object.keys(collections) as (keyof typeof collections)[]) {
        const collection = source.collection(name);
        const expected = await collection.countDocuments();
        const batch = [];
        let count = 0;
        for await (const item of collection.find().batchSize(100)) {
          batch.push(item);
          if (batch.length === 100) await importBatch(client, name, batch.splice(0));
          count++;
        }
        if (batch.length) await importBatch(client, name, batch);
        const result = await client.query(`SELECT count(*)::int AS n FROM ${collections[name]}`);
        if (count !== expected || result.rows[0].n !== expected || await collection.countDocuments() !== expected) {
          throw new Error(`Count mismatch in ${name}`);
        }
        console.info(name, count, 'verified');
      }
      await client.query('COMMIT');
      console.info('Migration committed.');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await Promise.all([mongo.close(), disconnectDatabase()]);
  }
}

migrate().catch(error => {
  console.error('Migration failed.', error.constructor === Error ? error.message : error.name, error.code ?? '');
  process.exitCode = 1;
});
