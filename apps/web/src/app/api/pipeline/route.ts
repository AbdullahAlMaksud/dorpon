import { NextResponse } from 'next/server';
import { isReaderOrigin } from '@/lib/site-config';
import { apiUrl } from '@/lib/api-client';
import { fetchArticle } from '@/lib/api-client';
import { dailyTotal, pipelineJobSchema, pipelineRequestSchema, articlePreviewSchema } from '@dorpon/shared';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const readerJob = pipelineJobSchema.omit({ message: true });

async function proxy(request: Request) {
  if (request.method === 'POST' && !isReaderOrigin(request)) {
    return NextResponse.json({ error: { message: 'এই পেজ থেকেই রান শুরু করুন।' } }, { status: 403 });
  }
  const secret = process.env.API_SECRET;
  if (!secret) {
    return NextResponse.json({ error: { message: 'এখন নতুন খবর আনা যাচ্ছে না।' } }, { status: 503 });
  }
  const id = new URL(request.url).searchParams.get('id');
  if (id && !/^[a-f\d-]{36}$/i.test(id)) {
    return NextResponse.json({ error: { message: 'রান খুঁজে পাওয়া যায়নি।' } }, { status: 400 });
  }
  try {
    let input: unknown;
    if (request.method === 'POST') {
      const parsed = pipelineRequestSchema.safeParse(await request.json().catch(() => ({})));
      if (!parsed.success) {
        return NextResponse.json({ error: { message: 'রানের অপশন সঠিক নয়।' } }, { status: 400 });
      }
      input = parsed.data;
    }
    const path = '/api/v1/pipeline/jobs' + (id ? '/' + encodeURIComponent(id) : '');
    const response = await fetch(apiUrl(path), {
      method: request.method,
      headers: { 'x-api-secret': secret, 'Content-Type': 'application/json' },
      body: request.method === 'POST' ? JSON.stringify(input) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(90000),
      redirect: 'error',
    });
    const data: unknown = await response.json();
    if (!response.ok) {
      return NextResponse.json({ error: { message: 'এখন নতুন খবর আনা যাচ্ছে না।' } }, { status: response.status });
    }
    if (request.method === 'GET' && !id) {
      const body = data as { job: unknown };
      const job = body.job ? readerJob.parse(body.job) : null;
      const articles = job ? (await Promise.all(job.articleIds.slice(0, dailyTotal).map((articleId) =>
        fetchArticle(articleId).then((article) => article ? articlePreviewSchema.parse(article) : null).catch(() => null),
      ))).filter(Boolean) : [];
      return NextResponse.json({ job, articles }, { headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json(readerJob.parse(data), {
      status: response.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json({ error: { message: 'নিউজ সার্ভারের সঙ্গে সংযোগ করা যায়নি। আবার চেষ্টা করুন।' } }, { status: 502 });
  }
}

export const GET = proxy;
export const POST = proxy;
