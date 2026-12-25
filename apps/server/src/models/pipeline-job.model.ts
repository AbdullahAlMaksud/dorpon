import type { PipelineJob, PipelineMode } from '@dorpon/shared';
import { pool } from '../config/db.js';

type Job = Omit<PipelineJob, 'id' | 'startedAt' | 'deadlineAt' | 'nextRunAt'> & {
  _id: string; startedAt: Date; deadlineAt: Date; nextRunAt: Date; fallbackUsed: boolean; failureCode?: string;
};

export const PipelineJobModel = {
  async get(id?: string): Promise<Job | null> {
    const { rows } = id
      ? await pool.query('SELECT data FROM pipeline_jobs WHERE _id=$1', [id])
      : await pool.query("SELECT data FROM pipeline_jobs ORDER BY data->>'startedAt' DESC LIMIT 1");
    const job = rows[0]?.data;
    if (!job) return null;
    return { ...job, startedAt: new Date(job.startedAt), deadlineAt: new Date(job.deadlineAt), nextRunAt: new Date(job.nextRunAt) };
  },
  async create(input: Pick<Job, '_id' | 'startedAt' | 'deadlineAt' | 'nextRunAt' | 'stage'> & { mode: PipelineMode }) {
    const job = { processed: 0, total: 0, saved: 0, articleIds: [], fallbackUsed: false, ...input };
    await pool.query('INSERT INTO pipeline_jobs VALUES ($1,$2)', [job._id, job]);
    return job;
  },
  async updateOne(filter: { _id: string; stage?: { $in: string[] } }, update: { $set: object }) {
    await pool.query(`UPDATE pipeline_jobs SET data=data || $2::jsonb
      WHERE _id=$1 AND ($3::text[] IS NULL OR data->>'stage'=ANY($3))`, [filter._id, update.$set, filter.stage?.$in]);
  },
};
