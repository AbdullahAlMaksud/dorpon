'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { pipelineJobSchema, pipelineRefreshSchema, type PipelineRefresh } from '@dorpon/shared';

const activeStages = new Set(['scraping', 'filtering', 'grouping', 'translating']);

export function VisitNewsRefresh() {
  const router = useRouter();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    function pause(ms: number) {
      return new Promise<void>((resolve, reject) => {
        signal.throwIfAborted();
        const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, ms);
        function abort() { clearTimeout(timer); reject(signal.reason); }
        signal.addEventListener('abort', abort, { once: true });
      });
    }
    async function read(path: string, method = 'GET') {
      const response = await fetch(path, { method, cache: 'no-store', signal });
      if (!response.ok) throw new Error('News refresh unavailable');
      return response.json() as Promise<unknown>;
    }
    async function refresh() {
      let result: PipelineRefresh | undefined;
      for (let attempt = 0; attempt < 2; attempt++) {
        try { result = pipelineRefreshSchema.parse(await read('/api/news-refresh', 'POST')); break; }
        catch (cause) { signal.throwIfAborted(); if (attempt === 1) throw cause; await pause(10000); }
      }
      if (!result || result.reason === 'fresh' || result.reason === 'cooldown') return;
      let current = result.job;
      // A lease can be held by a freshness check or a new job not yet visible in PostgreSQL.
      const waitingForJob = () => !current || (result.reason === 'running' && !activeStages.has(current.stage));
      for (let attempt = 0; waitingForJob() && attempt < 3; attempt++) {
        await pause(2500);
        const latest = await read('/api/pipeline') as { job: unknown };
        current = latest.job ? pipelineJobSchema.parse(latest.job) : null;
      }
      if (!current || waitingForJob()) return;
      let saved = current.saved;
      let failures = 0;
      const pollLimit = Math.ceil(Math.max(0, Date.parse(current.deadlineAt) - Date.now()) / 2500) + 24;
      for (let poll = 0; activeStages.has(current.stage) && poll < pollLimit; poll++) {
        await pause(2500);
        try {
          current = pipelineJobSchema.parse(await read('/api/pipeline?id=' + current.id));
          failures = 0;
        } catch (cause) { signal.throwIfAborted(); if (++failures >= 3) throw cause; continue; }
        if (current.saved !== saved) { saved = current.saved; router.refresh(); }
      }
      if (!activeStages.has(current.stage)) router.refresh();
    }
    void refresh().catch(() => {
      // Background refresh is best-effort. Only the collection dialog shows feedback.
    });
    return () => controller.abort();
  }, [router]);

  return null;
}
