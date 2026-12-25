import { randomUUID } from 'node:crypto';
import { pool } from '../config/db.js';
import { AppError } from '../middleware/error.middleware.js';

const LEASE_ID = 'daily-news';

export async function withPipelineLease<T>(
  leaseSeconds: number,
  shutdown: AbortSignal,
  run: (signal: AbortSignal) => Promise<T>,
) {
  shutdown.throwIfAborted();
  const owner = randomUUID();
  const leaseMs = leaseSeconds * 1000;
  const lostLease = new AbortController();
  const signal = AbortSignal.any([shutdown, lostLease.signal]);

  const acquired = await pool.query(`INSERT INTO pipeline_leases VALUES ($1,$2,now()+$3 * interval '1 second')
    ON CONFLICT (_id) DO UPDATE SET owner=$2, "expiresAt"=excluded."expiresAt"
    WHERE pipeline_leases."expiresAt"<=now()`, [LEASE_ID, owner, leaseSeconds]);
  if (!acquired.rowCount) throw new AppError(409, 'PIPELINE_RUNNING', 'A pipeline run is already in progress');

  let heartbeat: Promise<void> | undefined;
  const timer = setInterval(() => {
    if (heartbeat || signal.aborted) return;
    heartbeat = pool.query(`UPDATE pipeline_leases SET "expiresAt"=now()+$3 * interval '1 second'
      WHERE _id=$1 AND owner=$2 AND "expiresAt">now()`, [LEASE_ID, owner, leaseSeconds]).then(({ rowCount }) => {
      if (!rowCount) throw new Error('Pipeline lease expired');
    }).catch(() => {
      lostLease.abort(new AppError(503, 'PIPELINE_LEASE_LOST', 'Pipeline lease could not be renewed'));
    }).finally(() => {
      heartbeat = undefined;
    });
  }, leaseMs / 3);
  timer.unref();

  try {
    return await run(signal);
  } finally {
    clearInterval(timer);
    await heartbeat;
    try {
      await pool.query('DELETE FROM pipeline_leases WHERE _id=$1 AND owner=$2', [LEASE_ID,owner]);
    } catch {
      console.error('Could not release pipeline lease. It will expire automatically.');
    }
  }
}
