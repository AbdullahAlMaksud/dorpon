import { pool, db } from '../config/db.js';
import { dailyLimits as limits, dailyLongTarget, dailyTotal, longArticleWords } from '@dorpon/shared';
import { ArticleModel } from '../models/article.model.js';
import { AppError, isDuplicateKey } from '../middleware/error.middleware.js';

const dhaka = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Dhaka' });
const pacific = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Los_Angeles' });
export { limits };
type Section = keyof typeof limits;

export function edition(date: Date) {
  const day = dhaka.format(date);
  const start = new Date(day + 'T00:00:00+06:00');
  return { day, start, end: new Date(+start + 86400000) };
}

// Count pre-migration articles too. A source's dateline and subsequent edits
// must never change the edition that consumed this place.
export async function dailyCounts(date: Date) {
  const { start, end } = edition(date);
  const countsByCategory = await db.rows<{ _id: Section; count: number; long: number }>(`SELECT category AS _id, count(*)::int AS count, count(*) FILTER (WHERE "sourceWords">=$3)::int AS long FROM articles WHERE "createdAt">= $1 AND "createdAt"<$2 AND category=ANY($4) GROUP BY category`, [start,end,longArticleWords,Object.keys(limits)]);
  const counts = { science: 0, facts: 0, long: 0 };
  for (const row of countsByCategory) {
    counts[row._id] = row.count;
    counts.long += row.long;
  }
  return counts;
}

export function shortSlots(counts: Awaited<ReturnType<typeof dailyCounts>>) {
  return Math.max(0, dailyTotal - counts.science - counts.facts - Math.max(0, dailyLongTarget - counts.long));
}

export function nextSlot(category: Section, count: number, now: Date) {
  if (count >= limits[category]) return null;
  return { category, editionDay: edition(now).day, editionSlot: count + 1, createdAt: now };
}

// The shared pipeline lease serializes writers. A unique index on the
// article itself also guards against a stale writer. No reservation can leak.
export async function publish(category: Section, story: Record<string, unknown> & { sourceWords: number }) {
  const now = new Date();
  const counts = await dailyCounts(now);
  if (story.sourceWords < longArticleWords && !shortSlots(counts)) return null;
  const insertedAt = new Date();
  if (edition(now).day !== edition(insertedAt).day) return null;
  const slot = nextSlot(category, counts[category], insertedAt);
  if (!slot) return null;
  try {
    return await ArticleModel.create({ ...story, ...slot, ...(category === 'facts' ? { publishedDate: insertedAt } : {}) });
  } catch (error) {
    if (isDuplicateKey(error)) return null;
    throw error;
  }
}

export const dailyRequests = 50;
export async function localBudgetAvailable(date: Date) {
  const result = await pool.query('SELECT calls FROM gemini_budgets WHERE _id=$1', [edition(date).day]);
  return (result.rows[0]?.calls ?? 0) < dailyRequests;
}

export async function reserveGeminiRequest() {
  const result = await pool.query(`INSERT INTO gemini_budgets VALUES ($1, 1)
    ON CONFLICT (_id) DO UPDATE SET calls=gemini_budgets.calls+1 WHERE gemini_budgets.calls<$2`,
    [dhaka.format(new Date()), dailyRequests]);
  if (!result.rowCount) throw new AppError(429, 'AI_LOCAL_BUDGET', 'আজকের অনুবাদের সীমা শেষ হয়েছে।');
}

export function providerReset(now: number) {
  const today = pacific.format(now);
  // Find the next Pacific midnight, including both daylight saving changes.
  let time = Math.floor(now / 3600000) * 3600000;
  while (pacific.format(time) === today) time += 3600000;
  return time;
}
