import { model, Schema } from 'mongoose';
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
  const rows = await ArticleModel.aggregate<{ _id: Section; count: number; long: number }>([
    { $match: { createdAt: { $gte: start, $lt: end }, category: { $in: Object.keys(limits) } } },
    { $group: { _id: '$category', count: { $sum: 1 },
      long: { $sum: { $cond: [{ $gte: ['$sourceWords', longArticleWords] }, 1, 0] } },
    } },
  ]);
  const counts = { science: 0, facts: 0, long: 0 };
  for (const row of rows) {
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

// The shared pipeline lease serializes writers. A unique Mongo index on the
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

const Budget = model('GeminiBudget', new Schema({
  _id: String, calls: Number,
}, { versionKey: false }));
export const dailyRequests = 50;
export async function localBudgetAvailable(date: Date) {
  const budget = await Budget.findById(edition(date).day).lean();
  return (budget?.calls ?? 0) < dailyRequests;
}

export async function reserveGeminiRequest() {
  const filter = { _id: dhaka.format(new Date()), calls: { $lt: dailyRequests } };
  const increment = { $inc: { calls: 1 } };
  try {
    await Budget.updateOne(filter, increment, { upsert: true });
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    // Concurrent first requests may race to create the same counter. A duplicate
    // insert only means the day exists, so retry the capped increment once.
    const result = await Budget.updateOne(filter, increment);
    if (!result.matchedCount) throw new AppError(429, 'AI_LOCAL_BUDGET', 'আজকের অনুবাদের সীমা শেষ হয়েছে।');
  }
}

export function providerReset(now: number) {
  const today = pacific.format(now);
  // Find the next Pacific midnight, including both daylight saving changes.
  let time = Math.floor(now / 3600000) * 3600000;
  while (pacific.format(time) === today) time += 3600000;
  return time;
}
