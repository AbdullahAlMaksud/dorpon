'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, LoaderCircle, Search } from 'lucide-react';
import { categories, type ArticlePreview } from '@dorpon/shared';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { newsHref } from '@/lib/news-format';

type Match = Pick<ArticlePreview, 'id' | 'title' | 'category'>;

export function NewsSearch({ initialQuery }: { initialQuery: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k' || event.isComposing) return;
      if (!open && document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      if (!event.repeat) setOpen(!open);
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button aria-label="খবর খুঁজুন" aria-keyshortcuts="Control+K Meta+K">
          <Search size={20} /><span className="hidden md:inline">খুঁজুন</span>
        </button>
      </DialogTrigger>
      <DialogContent className="top-[8dvh] block w-[calc(100%-2rem)] max-w-2xl translate-y-0 overflow-hidden bg-card/95 p-0 shadow-2xl backdrop-blur-xl sm:top-[18dvh] [&>button]:top-6">
        <DialogTitle className="sr-only">খবর খুঁজুন</DialogTitle>
        <DialogDescription className="sr-only">তীরচিহ্ন দিয়ে খবর বাছুন। এন্টার চাপলে নির্বাচিত খবর বা সব ফলাফল খুলবে।</DialogDescription>
        <SearchBox initialQuery={initialQuery} close={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function SearchBox({ initialQuery, close }: { initialQuery: string; close: () => void }) {
  const router = useRouter();
  const [text, setText] = useState(initialQuery);
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const query = text.trim();

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/search?q=' + encodeURIComponent(query), {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        if (!response.ok) throw new Error('Search unavailable');
        const items: Match[] = await response.json();
        if (!controller.signal.aborted) setMatches(items);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);

  const options = query ? [
    { title: '“' + query + '” দিয়ে সব ফলাফল দেখুন', href: newsHref(undefined, 1, undefined, query), label: '' },
    ...(matches ?? []).map(item => ({ title: item.title, href: '/article/' + item.id, label: categories[item.category] })),
  ] : [];
  function visit(href: string) {
    close();
    router.push(href);
  }
  return (
    <form role="search" onSubmit={event => {
      event.preventDefault();
      if (options[index]) visit(options[index].href);
    }}>
      <div className="flex h-16 items-center gap-3 pl-5 pr-12">
        {query && !matches && !failed ? <LoaderCircle className="shrink-0 animate-spin text-muted-foreground" /> : <Search className="shrink-0 text-muted-foreground" />}
        <input autoFocus role="combobox" aria-label="শিরোনাম খুঁজুন" aria-autocomplete="list"
          aria-controls="search-results" aria-expanded={!!query} aria-activedescendant={query ? 'match-' + index : undefined}
          className="min-w-0 flex-1 bg-transparent text-lg outline-none sm:text-2xl"
          autoComplete="off" enterKeyHint="search" maxLength={100} value={text} placeholder="খবরের শিরোনাম খুঁজুন…"
          onChange={event => {
            if (event.target.value.trim() !== query) {
              setMatches(null);
              setFailed(false);
              setIndex(0);
            }
            setText(event.target.value);
          }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || !options.length || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
            event.preventDefault();
            const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
            setIndex(next);
            document.getElementById('match-' + next)?.scrollIntoView({ block: 'nearest' });
          }} />
      </div>
      <div id="search-results" role="listbox" aria-label="মিল পাওয়া খবর" hidden={!query}
        className="dialog-scroll max-h-[55dvh] overflow-y-auto overscroll-contain px-2 pb-2" data-lenis-prevent>
        {options.map((option, i) => (
          <div key={option.href} role="option" id={'match-' + i} aria-selected={index === i}
            onMouseMove={() => setIndex(i)} onMouseDown={event => event.preventDefault()} onClick={() => visit(option.href)}
            className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-3 aria-selected:bg-muted">
            <ArrowUpRight size={17} className="shrink-0 text-muted-foreground" />
            <span className="line-clamp-2 flex-1">{option.title}</span>
            <span className="hidden text-sm text-muted-foreground sm:inline">{option.label}</span>
          </div>
        ))}
      </div>
      <div role="status" className="bg-muted/60 px-5 py-2 text-sm text-muted-foreground">
        {failed ? 'এখন পরামর্শ দেখানো যাচ্ছে না। সব ফলাফল দেখতে এন্টার চাপুন।'
          : matches?.length === 0 ? 'এই শিরোনামে কোনো খবর পাওয়া যায়নি।'
          : '↑ ↓ বাছুন　↵ খুলুন　Esc বন্ধ করুন'}
      </div>
    </form>
  );
}
