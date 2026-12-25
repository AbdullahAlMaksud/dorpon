'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { House, Moon, Sun } from 'lucide-react';
import { activeCategories, categories } from '@dorpon/shared';
import { useReaderSettings } from '@/components/reader-settings-provider';
import { SourcesDropdown } from '@/components/sources-dropdown';
import { NewsSearch } from '@/components/news-search';
import { SavedStories } from '@/components/saved-stories';
import { formatNewsDate, newsHref } from '@/lib/news-format';
import { Button } from '@/components/ui/button';
import { ToolbarItem } from '@/components/ui/toolbar';

const shortDate = new Intl.DateTimeFormat('bn-BD', { day: 'numeric', month: 'long', timeZone: 'Asia/Dhaka' });
const weekday = new Intl.DateTimeFormat('bn-BD', { weekday: 'long', timeZone: 'Asia/Dhaka' });

export function EditionDate() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  return <div className="edition-date">
    <svg aria-hidden="true" viewBox="0 0 64 46" width="58" fill="none" stroke="currentColor" strokeWidth="1.5">
      {Array.from({ length: 19 }, (_, i) =>
        <path key={i} transform={'rotate(' + (i * 9 - 81) + ' 32 32)'} d={i % 2 ? 'M32 14V7' : 'M32 14V2'} />)}
      <path fill="currentColor" d="M18 32a14 14 0 0 1 28 0Z" />
      <path d="M1 32H63M8 36H56M16 40H48M25 44H39" />
    </svg>
    <div><strong suppressHydrationWarning>{weekday.format(now)}</strong>
      <span className="full-date" suppressHydrationWarning>{formatNewsDate(now.toISOString())}</span>
      <span className="short-date" suppressHydrationWarning>{shortDate.format(now)}</span>
    </div>
  </div>;
}

export function ThemeToggle() {
  const { settings, update } = useReaderSettings();
  const dark = settings.theme === 'dark' || settings.theme === 'slate';
  return <ToolbarItem label={dark ? 'হালকা থিম' : 'গাঢ় থিম'}>
    <Button size="icon" variant="secondary" onClick={() => update({ theme: dark ? 'light' : 'dark' })}>
      {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
    </Button>
  </ToolbarItem>;
}

export function Navigation() {
  const params = useSearchParams();
  const path = usePathname();
  const current = path === '/' && !params.get('q')
    ? params.get('category') || params.get('sort') || 'home' : '';

  return (
    <nav className="paper-nav" aria-label="প্রধান নেভিগেশন">
      <Link href="/" aria-current={current === 'home' ? 'page' : undefined} aria-label="প্রথম পাতা">
        <House size={18} /><span className="hidden sm:inline">প্রথম পাতা</span>
      </Link>
      <Link href="/?sort=latest" aria-current={current === 'latest' ? 'page' : undefined}>সর্বশেষ</Link>
      {activeCategories.map(key => <Link key={key} href={newsHref(key)}
        aria-current={current === key ? 'page' : undefined}>{categories[key]}</Link>)}
      <SourcesDropdown />
      <div className="nav-tools">
        <NewsSearch initialQuery={params.get('q') ?? ''} />
        <SavedStories />
      </div>
    </nav>
  );
}
