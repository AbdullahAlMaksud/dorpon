'use client';

import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { ToolbarItem } from '@/components/ui/toolbar';
import { PipelinePanel } from '@/components/pipeline-panel';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

export function PipelineDialog({ canCollect }: { canCollect: boolean }) {
  if (!canCollect) return (
    <ToolbarItem label="সর্বশেষ প্রকাশিত খবর দেখুন">
      <Button asChild size="icon">
        <a href="/?sort=latest"><RefreshCw aria-hidden /></a>
      </Button>
    </ToolbarItem>
  );
  return <CollectionDialog />;
}

function CollectionDialog() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <ToolbarItem label="নতুন খবর আনুন">
        <DialogTrigger asChild>
          <Button size="icon"><RefreshCw aria-hidden /></Button>
        </DialogTrigger>
      </ToolbarItem>
      <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] max-w-3xl gap-0 overflow-y-auto p-0" data-lenis-prevent>
        <DialogHeader className="p-5 pr-12 text-left sm:px-6">
          <DialogTitle className="text-xl">নতুন খবর আনতে চান?</DialogTitle>
          <DialogDescription className="text-base">অনুমোদিত সংবাদমাধ্যম থেকে প্রতিবেদন সংগ্রহ ও বাংলায় অনুবাদ করুন।</DialogDescription>
        </DialogHeader>
        <p className="bg-muted px-5 py-4 text-base leading-relaxed sm:px-6">
          আজকের সব লেখা প্রকাশ না হলে সাইটে এলে বাকি লেখাগুলো আনার চেষ্টা করা হয়। এতে কয়েক মিনিট লাগতে পারে। এই উইন্ডো বন্ধ করলেও কাজ চলবে।
        </p>
        {open && <PipelinePanel onArticleOpen={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}
