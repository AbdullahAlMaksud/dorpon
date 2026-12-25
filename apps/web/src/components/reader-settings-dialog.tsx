'use client';

import { Settings2 } from 'lucide-react';
import { ToolbarItem } from '@/components/ui/toolbar';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useReaderSettings } from '@/components/reader-settings-provider';
import { readerThemes, type ReaderSettings } from '@/lib/reader-settings';
import { banglaNumber } from '@/lib/news-format';

function SpacingSlider({ id, label, value, min, max, step, pixels = false, onChange }: {
  id: string; label: string; value: number; min: number; max: number; step: number;
  pixels?: boolean; onChange: (value: number) => void;
}) {
  return <div className="space-y-3 sm:space-y-4">
    <div className="flex items-center justify-between gap-3">
      <Label id={id + '-label'} className="text-base">{label}</Label>
      <span className="text-sm text-muted-foreground">{banglaNumber.format(value)}{pixels ? ' পিক্সেল' : ''}</span>
    </div>
    <Slider aria-labelledby={id + '-label'} aria-label={label} min={min} max={max} step={step} value={[value]} onValueChange={(values) => onChange(values[0] ?? value)} />
  </div>;
}

export function ReaderSettingsDialog() {
  const { settings, update, reset } = useReaderSettings();
  return (
    <Dialog>
      <ToolbarItem label="পড়ার সেটিংস">
        <DialogTrigger asChild>
          <Button variant="secondary" size="icon"><Settings2 aria-hidden /></Button>
        </DialogTrigger>
      </ToolbarItem>
      <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0 sm:max-w-xl" data-lenis-prevent>
        <DialogHeader className="p-4 pr-12 text-left sm:p-6 sm:pr-12">
          <DialogTitle className="text-2xl">পড়ার সেটিংস</DialogTitle>
          <DialogDescription className="text-base">নিজের মতো সাজিয়ে পড়ুন। এই ব্রাউজারেই আপনার পছন্দ সেভ থাকবে।</DialogDescription>
        </DialogHeader>
        <div className="dialog-scroll grid min-h-0 gap-4 overflow-y-auto overscroll-contain px-4 pb-5 pt-1 sm:gap-6 sm:px-6 sm:pb-7">
          <div className="space-y-2">
            <Label htmlFor="reader-font" className="text-base">পড়ার ফন্ট</Label>
            <Select value={settings.font} onValueChange={(font) => update({ font: font as ReaderSettings['font'] })}>
              <SelectTrigger id="reader-font" aria-label="পড়ার ফন্ট" className="h-11 text-base"><SelectValue /></SelectTrigger>
              <SelectContent data-lenis-prevent>
                <SelectItem value="noto" className="min-h-10 text-base">নটো সেরিফ বাংলা</SelectItem>
                <SelectItem value="bornomala" className="min-h-10 text-base">বর্ণমালা ভিনটেজ</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <SpacingSlider id="reader-size" label="লেখার আকার" value={settings.fontSize} min={18} max={30} step={1} pixels onChange={(fontSize) => update({ fontSize })} />
          <div className="grid gap-3 min-[360px]:grid-cols-2 sm:gap-4">
            <div className="space-y-2">
              <Label htmlFor="reader-width" className="text-base">পাতার প্রস্থ</Label>
              <Select value={settings.width} onValueChange={(width) => update({ width: width as ReaderSettings['width'] })}>
                <SelectTrigger id="reader-width" aria-label="পাতার প্রস্থ" className="h-11 text-base"><SelectValue /></SelectTrigger>
                <SelectContent data-lenis-prevent><SelectItem value="compact">সরু</SelectItem><SelectItem value="comfortable">স্বাভাবিক</SelectItem><SelectItem value="wide">প্রশস্ত</SelectItem></SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="reader-align" className="text-base">লেখার বিন্যাস</Label>
              <Select value={settings.align} onValueChange={(align) => update({ align: align as ReaderSettings['align'] })}>
                <SelectTrigger id="reader-align" aria-label="লেখার বিন্যাস" className="h-11 text-base"><SelectValue /></SelectTrigger>
                <SelectContent data-lenis-prevent><SelectItem value="left">বামে</SelectItem><SelectItem value="justify">দুই পাশে সমান</SelectItem><SelectItem value="center">মাঝে</SelectItem></SelectContent>
              </Select>
            </div>
          </div>
          <SpacingSlider id="reader-lines" label="লাইনের ফাঁক" value={settings.lineHeight} min={1.5} max={2.4} step={0.1} onChange={(lineHeight) => update({ lineHeight })} />
          <SpacingSlider id="reader-paragraphs" label="অনুচ্ছেদের ফাঁক" value={settings.paragraphSpacing} min={8} max={48} step={4} pixels onChange={(paragraphSpacing) => update({ paragraphSpacing })} />
          <div className="flex min-h-11 items-center gap-3 rounded-xl bg-muted p-3">
            <Checkbox id="reader-indent" checked={settings.indent} onCheckedChange={(checked) => update({ indent: checked === true })} />
            <Label htmlFor="reader-indent" className="cursor-pointer text-base leading-relaxed">পরের অনুচ্ছেদগুলোর প্রথম লাইন একটু ভেতরে</Label>
          </div>
          <fieldset>
            <legend className="mb-3 text-base font-semibold">থিম</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {readerThemes.map(({ value, label, swatch }) => (
                <Button key={value} type="button" variant="outline" aria-pressed={settings.theme === value} onClick={() => update({ theme: value })} className="min-h-11 px-2 text-base aria-pressed:bg-primary aria-pressed:text-primary-foreground">
                  <span aria-hidden="true" className="size-3.5 shrink-0 rounded-full shadow-sm" style={{ background: swatch }} />{label}
                </Button>
              ))}
            </div>
            <p className="mt-3 text-sm text-muted-foreground">থিম বদলাতে কীবোর্ডে <kbd className="rounded bg-muted px-1.5 py-0.5 text-foreground">D</kbd> চাপুন।</p>
          </fieldset>
          <div className="reader-preview rounded-xl bg-muted p-4" style={{ fontSize: settings.fontSize, lineHeight: settings.lineHeight, textAlign: settings.align }}>
            <p>বিজ্ঞান আমাদের প্রশ্ন করতে শেখায়। ছোট একটি প্রশ্ন থেকেই শুরু হতে পারে নতুন আবিষ্কার।</p>
            <p style={{ marginTop: settings.paragraphSpacing, textIndent: 'var(--reader-indent)' }}>জানার এই যাত্রায় প্রতিটি প্রশ্নই গুরুত্বপূর্ণ। Science begins with curiosity.</p>
          </div>
          <Button type="button" variant="outline" onClick={reset} className="min-h-11 text-base">ডিফল্ট সেটিংসে ফিরুন</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
