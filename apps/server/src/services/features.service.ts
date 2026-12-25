import { articleBodySchema, articleContentVersion, newsHeadlineSchema } from '@dorpon/shared';
import { assertTranslationNumbers } from './translation-numbers.js';
import type { ArticleBlock, CoverImage, OriginalSource } from '@dorpon/shared';
import { z } from 'zod';
import { rows } from '../config/db.js';
import { edition } from './publication.service.js';

export type Feature = {
  key: string;
  title: string;
  paragraphs: string[];
  sources: [OriginalSource, OriginalSource] | [OriginalSource];
  body?: ArticleBlock[];
  coverImages?: CoverImage[];
  image?: string;
  credit?: string;
  reviewed?: { title: string; paragraphs: string[] };
};

// Original editorial copy. Add reviewed features here with a stable key and two
// independent references. Never use outside text or images without permission.
export const editorial: Feature[] = [
  {
    key: 'penny-black',
    image: 'https://images.metmuseum.org/CRDImages/es/web-large/DP328201.jpg',
    reviewed: {
      title: 'এক পেনির কালো ডাকটিকিট যেভাবে বদলে দিয়েছিল চিঠি পাঠানোর নিয়ম',
      paragraphs: [
        'দরজায় ডাকপিয়ন। আপনার নামে চিঠি এসেছে। কিন্তু খাম খোলার আগেই গুনতে হবে ডাকমাশুল। একসময় এভাবেও চিঠি বিলি হতো। ভেবে দেখুন, বন্ধুকে জরুরি চিঠি পাঠালেন। অথচ তাঁর কাছে সে মুহূর্তে ডাকমাশুল দেওয়ার টাকা আছে কি না, তা জানার উপায় নেই।',
        'এই সমস্যার সমাধানে কাজে এল ছোট্ট এক টুকরো কাগজ। ১৮৩৭ সালে রোল্যান্ড হিল ব্রিটেনের ডাকমাশুলের নিয়ম সহজ করার প্রস্তাব দেন। তাঁর ভাবনা ছিল, যিনি চিঠি পাঠাবেন তিনিই মাশুল আগাম মিটিয়ে দেবেন। রসিদ হিসেবে চিঠির গায়ে সেঁটে দেবেন ছোট্ট একটি আঠালো কাগজ। খাম না খুলেই ডাককর্মী বুঝতে পারবেন, মাশুল দেওয়া হয়েছে।',
        '১৮৪০ সালের মে মাসে ব্রিটেনে বিক্রি শুরু হলো রানি ভিক্টোরিয়ার প্রতিকৃতি ছাপা কালো ডাকটিকিট। যুক্তরাজ্যের ভেতরে আধা আউন্স পর্যন্ত ওজনের চিঠি পাঠাতে এই একটি টিকিটই যথেষ্ট ছিল। দাম এক পেনি। দাম আর রং মিলিয়ে এর নাম হয়ে গেল পেনি ব্ল্যাক।',
        'এক আউন্স ওজনের চিঠির জন্য ছিল নীল টিকিট। দাম দুই পেনি। কালো টিকিটটি আগে বাজারে এসেছিল বলে বিশ্বের প্রথম আঠালো ডাকটিকিটের স্বীকৃতি পেয়েছে পেনি ব্ল্যাক। দুটির সুবিধা অবশ্য একই। প্রেরক একবার মাশুল মিটিয়ে টিকিট সেঁটে দিলেই চিঠির সঙ্গে পৌঁছে যেত মাশুল দেওয়ার প্রমাণও।',
      ],
    },
    title: 'How a tiny black stamp changed the way people paid to send a letter',
    paragraphs: [
      'A letter arrives at your door. Before you can read a word, you have to pay for its journey. That was one way postage used to work. Imagine the trouble for a sender who wanted to be sure that a friend could afford to accept a letter.',
      'A little piece of paper helped solve that problem. In 1837, Rowland Hill proposed that Britain simplify its postal charges. A sender would be able to pay in advance and put a small adhesive label on the letter as a receipt. The postal worker could see the proof without opening the envelope.',
      'In May 1840, Britain put a black stamp bearing a portrait of Queen Victoria on sale. It covered the cost of posting a letter weighing up to half an ounce within the United Kingdom. That price was one penny, hence the nickname Penny Black.',
      'There was a blue companion for a letter weighing an ounce. It cost two pennies. The black stamp went on sale first, earning it a place in history as the world’s first adhesive postage stamp. The real convenience lay in what both colours did. A sender could pay once, stick the receipt to the letter and send the proof of payment along with the message.',
    ],
    sources: [
      { name: 'US Postal Service', url: 'https://about.usps.com/who/profile/history/stamps-postcards.htm' },
      { name: 'Smithsonian National Postal Museum', url: 'https://postalmuseum.si.edu/exhibition/international-philately-europe-northern-europe/great-britain' },
    ],
  },
  {
    key: 'mercator-greenland',
    image: 'https://upload.wikimedia.org/wikipedia/commons/8/8d/Map_Of_The_World_on_Mercator%27s_Projection.jpg',
    credit: 'অ্যালভিন জুয়েট জনসন, ১৮৬০। ডেভিড রামসি ম্যাপ কালেকশন, উইকিমিডিয়া কমন্স',
    reviewed: {
      title: 'কিছু মানচিত্রে গ্রিনল্যান্ডকে পুরো দক্ষিণ আমেরিকার চেয়েও বড় দেখায় কেন?',
      paragraphs: [
        'মার্কেটর পদ্ধতিতে আঁকা বিশ্বমানচিত্রে গ্রিনল্যান্ড আর দক্ষিণ আমেরিকা খুঁজে দেখুন। উত্তরের এই দ্বীপটিকে গোটা মহাদেশের চেয়েও বড় মনে হতে পারে। এবার গ্লোবে জায়গা দুটি দেখুন। আসলে গ্রিনল্যান্ডের আয়তন দক্ষিণ আমেরিকার প্রায় আট ভাগের এক ভাগ। তাহলে মানচিত্রে এত বাড়তি জায়গা এল কোথা থেকে?',
        'একটা কমলার খোসা আস্ত ছাড়িয়ে টেবিলের ওপর সমান করে বিছানোর চেষ্টা করুন। কোথাও না কোথাও খোসা ছিঁড়তে হবে বা টেনে লম্বা করতে হবে। পৃথিবীর বাঁকানো পৃষ্ঠ সমতল কাগজে আঁকতে গিয়েও একই সমস্যা হয়। কিছুটা বিকৃতি থাকবেই। কোন বৈশিষ্ট্যটি অক্ষুণ্ন রাখা জরুরি, তা নির্ভর করে মানচিত্রটি কী কাজে লাগবে তার ওপর।',
        'কম্পাসে একই দিক ধরে চললে জাহাজ যে পথে এগোয়, মার্কেটর পদ্ধতির মানচিত্রে সেই পথটি সরলরেখা। এমন পথ আঁকতে নাবিকের তাই সুবিধা হয়। কিন্তু বিষুবরেখা থেকে মেরুর দিকে যত এগোবেন, মানচিত্রে একই দূরত্ব দেখাতে তত বেশি জায়গা লাগবে। সেখানকার ভূখণ্ডও তাই বড় দেখাবে।',
        'গ্রিনল্যান্ডের অবস্থান সুদূর উত্তরে। আর দক্ষিণ আমেরিকার বুক চিরে গেছে বিষুবরেখা। তাই একই মানচিত্রে দুটির আয়তন দুই রকম অনুপাতে বেড়ে যায়। আয়তনের তুলনা করতে চাইলে গ্লোব দেখুন। এমন মানচিত্রও বেছে নিতে পারেন যেখানে বিভিন্ন অঞ্চলের আয়তনের অনুপাত ঠিক রাখা হয়। সীমানার চেহারা একটু অচেনা লাগলেও তুলনাটা ঠিক হবে।',
      ],
    },
    title: 'Why does Greenland look larger than South America on some world maps?',
    paragraphs: [
      'Find Greenland and South America on a world map drawn using the Mercator projection. The northern island may look bigger than the entire continent. Now find the same places on a globe. Greenland is actually only about an eighth the size of South America. Where did all that extra land come from?',
      'Try peeling an orange and laying the skin flat in one piece. You would have to tear it or stretch parts of it. A mapmaker faces a similar choice when drawing the curved surface of the Earth on a flat sheet. Something has to change, and the best choice depends on what the reader needs to know.',
      'On a Mercator map, a course that follows a constant compass bearing appears as a straight line. That makes the map useful to a sailor plotting such a route. The cost of this convenience becomes especially clear as you look farther from the equator. The scale grows towards the poles, enlarging the areas shown there.',
      'Greenland lies far to the north while the equator runs through South America. The two are therefore magnified very differently. To compare how much space they cover, try an equal-area map or a globe. The outlines may look unfamiliar, but the comparison will be fair.',
    ],
    sources: [
      { name: 'US Geological Survey', url: 'https://www.usgs.gov/faqs/how-are-different-map-projections-used' },
      { name: 'Esri', url: 'https://doc.esri.com/en/arcgis-pro/latest/help/mapping/properties/mercator.html' },
    ],
  },
];

// Reuse the edited Gemini preview for the launch features, once per stable key.
export function reviewedFeature(feature: Feature) {
  if (!feature.reviewed) return;
  const { title, paragraphs } = feature.reviewed;
  if (paragraphs.length !== feature.paragraphs.length) throw new Error('Incomplete feature');
  paragraphs.forEach((text, index) => assertTranslationNumbers(feature.paragraphs[index]!, text));
  return {
    title: newsHeadlineSchema.parse(title), translation: paragraphs,
    body: articleBodySchema.parse(paragraphs.map(text => ({ type: 'paragraph', content: [{ text, marks: [] }] }))),
    translationVersion: articleContentVersion,
  };
}

const objectSchema = z.object({
  objectID: z.number().int(), isPublicDomain: z.literal(true), accessionNumber: z.string().min(1),
  title: z.string().min(3).max(160), objectDate: z.string().min(1), medium: z.string().min(2),
  objectName: z.string().min(1), department: z.string().min(1), culture: z.string(),
  artistDisplayName: z.string(), dimensions: z.string().max(450),
  objectWikidata_URL: z.string().regex(/^https?:\/\/www\.wikidata\.org\/wiki\/Q\d+$/),
  primaryImageSmall: z.string().regex(/^https:\/\/images\.metmuseum\.org\//),
});

async function getJSON(url: string, signal: AbortSignal) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Dorpon/1.0 (https://dorpon.abdullahalmaksud.com)' },
    redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  });
  if (!response.ok) throw new Error('Collection unavailable');
  return response.json();
}

export function museumFeature(raw: unknown, entity: unknown): Feature | undefined {
  const obj = objectSchema.parse(raw);
  const qid = obj.objectWikidata_URL.split('/').at(-1)!;
  const record = z.object({
    id: z.literal(qid), claims: z.record(z.string(), z.unknown()),
  }).parse(entity);
  const values = (prop: string) => z.array(z.object({
    mainsnak: z.object({ datavalue: z.object({ value: z.string() }) }),
  })).parse(record.claims[prop] ?? []).map(row => row.mainsnak.datavalue.value);
  if (!values('P3634').includes(String(obj.objectID)) || !values('P217').includes(obj.accessionNumber)) return;
  if (/arms and armor|weapon|firearm|pistol|sword|dagger|rifle|nude|gun|knife|military|armor|bow and arrow/i.test(
    [obj.department, obj.objectName, obj.title].join(' '))) return;
  const name = obj.title;
  return {
    key: 'met-' + obj.objectID,
    title: 'What the materials and details of ' + name + ' reveal about its history',
    paragraphs: [
      'Look at the picture before reading the label. What would you guess this object is made of? The Metropolitan Museum of Art in New York catalogues it as a ' + obj.objectName + '. Its title in the collection is “' + name + '”.',
      'The date on the museum record is ' + obj.objectDate + '. ' +
        (obj.artistDisplayName ? 'The name listed in the artist field is ' + obj.artistDisplayName + '. ' : '') +
        (obj.culture ? 'The record associates the work with this culture: ' + obj.culture + '.' : ''),
      'Now look again at the surface, the edges and the smallest details. The museum lists the materials and technique as follows: ' + obj.medium + '. ' +
        (obj.dimensions ? 'A photograph alone can make it hard to judge the actual size. The recorded measurements are ' + obj.dimensions.replace(/\s+/g, ' ') + '.' : ''),
      'How can you be sure you have found this particular work in another catalogue? The title may appear in another language, or several works may share a name. The museum assigns an accession number to distinguish the work. In this case it is ' + obj.accessionNumber + '. You can find that same identifier in both records linked below.',
    ],
    sources: [
      { name: 'The Metropolitan Museum of Art', url: 'https://www.metmuseum.org/art/collection/search/' + obj.objectID },
      { name: 'Wikidata', url: 'https://www.wikidata.org/wiki/' + qid },
    ],
    image: obj.primaryImageSmall,
  };
}

const collection = 'https://collectionapi.metmuseum.org/public/collection/';
export async function featuresForToday(now: Date, count: number, signal: AbortSignal) {
  if (!count) return [];
  const published = new Set((await rows<{key:string}>(`SELECT "featureKey" AS key FROM articles WHERE category='facts'`)).map(row => row.key));
  const features = editorial.filter(row => !published.has(row.key)).slice(0, count);
  if (features.length >= count) return features;
  try {
    const index = Math.floor(+edition(now).start / 86400000);
    const { objectIDs } = z.object({ objectIDs: z.array(z.number().int()) }).parse(
      await getJSON(collection + 'v1.1/search?isHighlight=true&hasImages=true&q=*&limit=100&offset=' + ((index * 37) % 1900), signal));
    for (const id of objectIDs.filter(id => !published.has('met-' + id)).slice(0, 12)) {
      try {
        const obj = objectSchema.parse(await getJSON(collection + 'v1/objects/' + id, signal));
        if (obj.objectID !== id) continue;
        const qid = obj.objectWikidata_URL.split('/').at(-1)!;
        const data = await getJSON('https://www.wikidata.org/wiki/Special:EntityData/' + qid + '.json', signal);
        const feature = museumFeature(obj, data.entities?.[qid]);
        if (feature) features.push(feature);
        if (features.length === count) break;
      } catch { signal.throwIfAborted(); }
    }
  } catch {
    signal.throwIfAborted();
    console.warn('Feature catalogue unavailable');
  }
  return features;
}
