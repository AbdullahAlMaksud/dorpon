import Link from 'next/link';
import { Suspense } from 'react';
import { ReaderSettingsDialog } from '@/components/reader-settings-dialog';
import { PipelineDialog } from '@/components/pipeline-dialog';
import { EditionDate, Navigation, ThemeToggle } from '@/components/navigation';
import { siteName } from '@/lib/site-config';
import { ReaderToolbar } from '@/components/ui/toolbar';

export function Header() {
  return (
    <header id="top" className="site-container paper-header">
      <div className="masthead">
        <EditionDate />
        <Link href="/" aria-label={siteName + ' - প্রথম পাতা'} className="brand-wordmark">
          <img src="/brand/logo-lockup.svg" alt={siteName} width={228} height={115} />
        </Link>
        <ReaderToolbar>
          <ThemeToggle />
          <ReaderSettingsDialog />
          <PipelineDialog canCollect={Boolean(process.env.API_SECRET)} />
        </ReaderToolbar>
      </div>
      <Suspense fallback={<div className="paper-nav" />}>
        <Navigation />
      </Suspense>
    </header>
  );
}
