'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, LayoutGrid, List } from 'lucide-react';
import { newsListSchema, type ArticlePreview } from '@dorpon/shared';
import { NewsCard } from '@/components/news-card';
import { Button } from '@/components/ui/button';

type View = 'grid' | 'list';
const storageKey = 'dorpon-news-view';

export function NewsFeed({ articles, supplements = [], section, infinite }: { articles: ArticlePreview[]; supplements?: ArticlePreview[]; section?: string; infinite: boolean }) {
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
  const seen = new Set<string>();
  const titles = new Set<string>();
  function unique(article: ArticlePreview) {
    const title = article.title.normalize().toLowerCase().replace(/[\s\p{P}\u200B-\u200D]+/gu, ' ').trim();
    const duplicate = seen.has(article.id) || (title && titles.has(title));
    seen.add(article.id);
    if (title) titles.add(title);
    return !duplicate;
  }
  const initial = section ? articles : articles.filter(unique);
  const pool = initial.concat(supplements.filter(unique));
  const lead = section ? undefined : pool.find(article => article.category === 'science');
  const facts = section ? [] : pool.filter(article => article.category === 'facts').slice(0, 4);
  const remaining = pool.filter(article => article !== lead && !facts.includes(article));
  remaining.push(...extra.filter(unique));
  const Heading = section ? 'h1' : 'h2';

  return <>
    {(lead || facts.length > 0) && <div className="front-page">
      {lead && <section className="science-lead" aria-labelledby="science-news">
        <div className="section-line">
          <h2 id="science-news">বিজ্ঞান</h2>
          <Link href="/?category=science">সব দেখুন <ArrowRight size={17} /></Link>
        </div>
        <NewsCard key={lead.id} article={lead} variant="lead" />
      </section>}
      {facts.length > 0 && (
        <aside className="latest" aria-labelledby="facts-news">
          <div className="section-line">
            <h2 id="facts-news">জানা-অজানা</h2>
            <Link href="/?category=facts">সব দেখুন <ArrowRight size={17} /></Link>
          </div>
          {facts.map(article => <NewsCard key={article.id} article={article} variant="brief" />)}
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
