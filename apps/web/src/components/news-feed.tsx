'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, LayoutGrid, List } from 'lucide-react';
import { newsListSchema, type ArticlePreview } from '@dorpon/shared';
import { NewsCard } from '@/components/news-card';
import { Button } from '@/components/ui/button';

type View = 'grid' | 'list';
const storageKey = 'dorpon-news-view';

export function NewsFeed({ articles, section, infinite }: { articles: ArticlePreview[]; section?: string; infinite: boolean }) {
  const [view, setView] = useState<View>('grid');
  const [extra, setExtra] = useState<ArticlePreview[]>([]);
  const [page, setPage] = useState(2);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error' | 'done'>('idle');
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!infinite || !sentinel.current || status !== 'idle' || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) setStatus('loading');
    }, { rootMargin: '0px 0px 450px' });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [infinite, status]);

  useEffect(() => {
    if (status !== 'loading') return;
    const controller = new AbortController();
    async function load() {
      const response = await fetch('/api/home-feed?page=' + page, { signal: controller.signal });
      if (!response.ok) throw new Error('News unavailable');
      const next = newsListSchema.parse(await response.json());
      if (controller.signal.aborted) return;
      setExtra(previous => previous.concat(next.articles));
      setPage(page + 1);
      setStatus(next.hasMore && page < 1000 ? 'idle' : 'done');
    }
    void load().catch(() => { if (!controller.signal.aborted) setStatus('error'); });
    return () => controller.abort();
  }, [page, status]);
  useEffect(() => {
    try { if ((localStorage.getItem(storageKey) ?? localStorage.getItem('biggandorpon-news-view')) === 'list') setView('list'); } catch { /* Storage may be unavailable. */ }
  }, []);
  function changeView(next: View) {
    setView(next);
    try { localStorage.setItem(storageKey, next); } catch { /* Keep the selection for this visit. */ }
  }
  const lead = section ? undefined : articles[0];
  const latest = lead ? articles.slice(1).sort((a, b) => b.publishedDate.localeCompare(a.publishedDate)).slice(0, 4) : [];
  const remaining = articles.filter(article => article !== lead && !latest.includes(article));
  // Rankings can change between requests. Keep the lead and briefs in their original slots.
  const seen = new Set(articles.map(article => article.id));
  for (const article of extra) {
    if (!seen.has(article.id)) remaining.push(article);
    seen.add(article.id);
  }
  const Heading = section ? 'h1' : 'h2';

  return <>
    {lead && <div className="front-page">
      <NewsCard key={lead.id} article={lead} variant="lead" />
      {latest.length > 0 && (
        <aside className="latest" aria-labelledby="latest-news">
          <div className="section-line">
            <h2 id="latest-news">সর্বশেষ</h2>
            <Link href="/?sort=latest">সব দেখুন <ArrowRight size={17} /></Link>
          </div>
          {latest.map(article => <NewsCard key={article.id} article={article} variant="brief" />)}
        </aside>
      )}
    </div>}
    {(remaining.length > 0 || infinite) && (
      <section aria-labelledby="archive-title" className="archive">
        <div className="section-line">
          <Heading id="archive-title">{section || 'আরও খবর'}</Heading>
          <div className="view-toggle" role="group" aria-label="খবর দেখার ধরন">
            <button aria-label="গ্রিড" aria-pressed={view === 'grid'} onClick={() => changeView('grid')}><LayoutGrid size={18} /></button>
            <button aria-label="তালিকা" aria-pressed={view === 'list'} onClick={() => changeView('list')}><List size={20} /></button>
          </div>
        </div>
        <div className="stories" data-news-view={view}>
          {remaining.map(article => <NewsCard key={article.id} article={article} />)}
        </div>
        {infinite && (
          <div ref={sentinel} className="mt-9 text-center text-muted-foreground" aria-live="polite">
            {status === 'done' ? 'সব খবর দেখানো হয়েছে' : (
              <Button className="rounded-none" variant="outline" disabled={status === 'loading'} onClick={() => setStatus('loading')}>
                {status === 'error' ? 'খবর আনতে সমস্যা হয়েছে। আবার চেষ্টা করুন' :
                  status === 'loading' ? 'খবর লোড হচ্ছে…' : 'আরও খবর দেখুন'}
              </Button>
            )}
            <noscript><Link href="/?page=2">পরের পাতা</Link></noscript>
          </div>
        )}
      </section>
    )}
  </>;
}
