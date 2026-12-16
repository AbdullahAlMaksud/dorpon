import type { ScienceTopic } from '@dorpon/shared';
import { ArticleModel } from '../models/article.model.js';

// Older editions have English source headlines but no topic from the science filter.
const subjects: [ScienceTopic, RegExp][] = [
  ['mathematics', /\b(math(ematic\w*)?|theorem|conjecture|geometry|prime numbers?|algebra|topology)\b/i],
  ['archaeology', /archaeolog|ancient (egypt|rome|roman|tomb)|stonehenge|artifact|amphitheat|statue|mumm(y|ies)|burial/i],
  ['health', /diabetes|disease|cancer|alzheimer|allerg|obesity|health|medicin|vaccine|therapy|drug|\baging\b|ageing|virus/i],
  ['physics', /quantum|electron|dark matter|gravity|gravitational|magneti|particle|photon|superconduct|nuclear|physics/i],
  ['space', /\b(mars|moon|sun|nasa|esa|space|cosmos|alien\w*|planet\w*|stars?|asteroid\w*|comet\w*)\b|astronom|galax|universe|meteor|solar|black hole|exoplanet|supermoon|cosmic|extraterrestrial/i],
  ['chemistry', /chemis|chemical|catalys|molecul|polymer|compound|periodic table|reaction|amino acid/i],
  ['biology', /biolog|\b(gene\w*|dna|cells?|bats?|fish|trout|brain\w*)\b|species|dinosaur|fossil|evolut|animal|insect|worm|caterpillar|fungus|microbe|plant|cephalopod|tardigrade/i],
  ['earth', /climate|warming|geolog|sediment|earthquake|ocean|volcan|glacier|environment|weather|pollution|atmospher/i],
];

// Reviewed ambiguous headlines from the first archive import.
const archiveCorrections: [ScienceTopic, RegExp][] = [
  ['earth', /বৈশ্বিক উষ্ণতা/],
  ['space', /সৌরজগতের বাইরে/],
  ['archaeology', /রোমান ফ্রেস্কো|চতুর্দশ শতকের এক কবরে/],
  ['biology', /স্পিনোসরাস|বিড়ালের ক্ষেত্রে প্রসবকালীন|কোষ ও কৃত্রিম বুদ্ধিমত্তা/],
  ['physics', /পদার্থবিজ্ঞানের দৃষ্টিতে/],
];

export function archiveTopic(headline: string, title = ''): ScienceTopic {
  return archiveCorrections.find(([, pattern]) => pattern.test(title))?.[0] ??
    subjects.find(([, pattern]) => pattern.test(headline))?.[0] ?? 'other';
}

export async function classifyArchive() {
  const filter = { category: 'science', topic: { $exists: false } } as const;
  const articles = ArticleModel.find(filter).select('_id title evidenceTitle').lean().cursor();
  for await (const article of articles) {
    await ArticleModel.updateOne({ ...filter, _id: article._id }, {
      $set: { topic: archiveTopic(article.evidenceTitle, article.title) },
    }, { timestamps: false });
  }
  for (const [topic, title] of archiveCorrections) {
    await ArticleModel.updateMany({
      category: 'science', topic: topic === 'earth' ? 'space' : 'other', title,
      createdAt: { $lt: new Date('2026-12-16T08:58:04Z') },
    }, { $set: { topic } }, { timestamps: false });
  }
}
