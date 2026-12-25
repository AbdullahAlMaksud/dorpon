import Link from 'next/link';
import type { Metadata } from 'next';
import { activeCategories, categories, newsQuerySchema, scienceTopicKeys, scienceTopics } from '@dorpon/shared';
import { NewsFeed } from '@/components/news-feed';
import { Button } from '@/components/ui/button';
import { fetchNews } from '@/lib/api-client';
import { banglaNumber, newsHref } from '@/lib/news-format';
import { JsonLd } from '@/components/json-ld';
import { siteDescription, siteHref, siteName, siteTitle, socialImage } from '@/lib/site-config';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export const maxDuration = 120;

function edition(params: Awaited<Props['searchParams']>) {
  const page = newsQuerySchema.shape.page.safeParse(Number(params.page ?? 1)).data ?? 1;
  const topic = scienceTopicKeys.find(key => key === params.topic);
  const category = topic ? 'science' : activeCategories.find(key => key === params.category);
  const sort = params.sort === 'latest' ? 'latest' as const : undefined;
  const q = newsQuerySchema.shape.q.safeParse(params.q).data || undefined;
  const section = q ? 'অনুসন্ধান ফলাফল “' + q.replaceAll('—', '-') + '”' : topic ? scienceTopics[topic] : sort ? 'সর্বশেষ খবর' : category ? categories[category] : undefined;
  const name = (section ?? 'সব খবর') + (page > 1 ? ' - পাতা ' + banglaNumber.format(page) : '');
  return { category, topic, sort, page, q, section, name, url: siteHref(newsHref(category, page, sort, q, topic)) };
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { name, section, url, page, q } = edition(await searchParams);
  const title = section || page > 1 ? name + ' | ' + siteName : siteTitle;
  return {
    ...(q ? { robots: { index: false } } : {}),
    title: { absolute: title },
    alternates: { canonical: url, languages: { 'bn-BD': url } },
    openGraph: { type: 'website', locale: 'bn_BD', siteName, title, description: siteDescription, url, images: [socialImage] },
    twitter: { card: 'summary_large_image', title, description: siteDescription, images: [socialImage] },
  };
}

export default async function Home({ searchParams }: Props) {
  const { category, topic, page, sort, q, section, name, url } = edition(await searchParams);
  const { articles, hasMore, offset } = await fetchNews(category, page, sort, q, topic);
  const home = !section && page === 1;
  const supplements = home ? await Promise.all((['science', 'facts'] as const).map(async key => {
    const limit = key === 'science' ? 1 : 4;
    if (articles.filter(article => article.category === key).length >= limit) return [];
    try {
      return (await fetchNews(key, 1)).articles.slice(0, limit);
    } catch {
      return [];
    }
  })) : [];

  return (
    <main id="main" className="site-container">
      <JsonLd data={{
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'Organization', '@id': siteHref('/#organization'), name: siteName, url: siteHref('/'), logo: { '@type': 'ImageObject', url: siteHref('/brand/logo-mark.png'), width: 512, height: 512 } },
          { '@type': 'WebSite', '@id': siteHref('/#website'), name: siteName, alternateName: 'dorpon', url: siteHref('/'), description: siteDescription, inLanguage: 'bn-BD', publisher: { '@id': siteHref('/#organization') } },
          {
            '@type': 'CollectionPage', '@id': url,
            name,
            description: siteDescription, inLanguage: 'bn-BD', isPartOf: { '@id': siteHref('/#website') },
            mainEntity: { '@type': 'ItemList', itemListElement: articles.map((article, index) => ({
              '@type': 'ListItem', position: offset + index + 1, name: article.title,
              url: siteHref('/article/' + article.id),
            })) },
          },
        ],
      }} />
      {(!category || category === 'science') && (
        <nav className="science-topics" aria-label="বিজ্ঞানের শাখা">
          <Link href={newsHref(category, 1, sort, q)} aria-current={!topic ? 'page' : undefined}>সব বিষয়</Link>
          {scienceTopicKeys.map(key => (
            <Link key={key} href={newsHref('science', 1, sort, q, key)} aria-current={key === topic ? 'page' : undefined}>
              {scienceTopics[key]}
            </Link>
          ))}
        </nav>
      )}
      <section className="edition">
        {articles.length === 0 ? (
          <div className="py-14 text-center">
            <h1 className="text-2xl font-bold">{q ? 'এই শিরোনামে কোনো খবর পাওয়া যায়নি' : 'এই পাতায় কোনো খবর নেই'}</h1>
            <Link className="mt-4 inline-block underline" href="/">প্রথম পাতায় ফিরুন</Link>
          </div>
        ) : (
          <NewsFeed key={home ? 'home' : url} articles={articles} supplements={supplements.flat()} section={home ? undefined : name} infinite={home && hasMore} />
        )}
        {!home && (page > 1 || hasMore) && (
          <nav aria-label="খবরের পাতা" className="mt-8 flex items-center justify-center gap-4">
            {page > 1 && <Button asChild variant="outline"><Link href={newsHref(category, page - 1, sort, q, topic)}>আগের পাতা</Link></Button>}
            <span aria-current="page" className="bg-muted px-4 py-2 text-sm">পাতা {banglaNumber.format(page)}</span>
            {hasMore && page < 1000 && <Button asChild variant="outline"><Link href={newsHref(category, page + 1, sort, q, topic)}>পরের পাতা</Link></Button>}
          </nav>
        )}
      </section>
    </main>
  );
}
