export const categories = {
  technology: 'প্রযুক্তি',
  world: 'আন্তর্জাতিক',
  business: 'অর্থনীতি',
  science: 'বিজ্ঞান',
  facts: 'জানা-অজানা',
  sports: 'খেলাধুলা',
} as const;

export const categoryKeys = ['technology', 'world', 'business', 'science', 'facts', 'sports'] as const;
export type Category = (typeof categoryKeys)[number];

export const scienceTopics = {
  physics: 'পদার্থবিজ্ঞান',
  chemistry: 'রসায়ন',
  biology: 'জীববিজ্ঞান',
  mathematics: 'গণিত',
  space: 'মহাকাশ',
  earth: 'পৃথিবী ও পরিবেশ',
  health: 'স্বাস্থ্য',
  archaeology: 'প্রত্নতত্ত্ব',
  other: 'অন্যান্য বিজ্ঞান',
} as const;
export type ScienceTopic = keyof typeof scienceTopics;
export const scienceTopicKeys = Object.keys(scienceTopics) as ScienceTopic[];
