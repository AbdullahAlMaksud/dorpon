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

export function archiveTopic(headline: string): ScienceTopic {
  return subjects.find(([, pattern]) => pattern.test(headline))?.[0] ?? 'other';
}

export async function classifyArchive() {
  const filter = { category: 'science', topic: { $exists: false } } as const;
  const articles = ArticleModel.find(filter).select('_id evidenceTitle').lean().cursor();
  for await (const article of articles) {
    await ArticleModel.updateOne({ ...filter, _id: article._id }, {
      $set: { topic: archiveTopic(article.evidenceTitle) },
    }, { timestamps: false });
  }
}
