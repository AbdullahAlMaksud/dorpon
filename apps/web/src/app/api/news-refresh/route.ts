import { NextResponse } from 'next/server';
import { isReaderOrigin } from '@/lib/site-config';
import { pipelineJobSchema, pipelineRefreshSchema } from '@dorpon/shared';
import { apiUrl } from '@/lib/api-client';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== 'Bearer ' + secret) {
    return new Response('Unauthorized', { status: 401 });
  }
  return refresh();
}

export async function POST(request: Request) {
  if (!isReaderOrigin(request)) {
    return NextResponse.json({ error: { message: 'এই সাইট থেকেই আপডেট শুরু করুন।' } }, { status: 403 });
  }
  return refresh();
}

const readerRefresh = pipelineRefreshSchema.extend({ job: pipelineJobSchema.omit({ message: true }).nullable() });

async function refresh() {
  const secret = process.env.API_SECRET;
  if (!secret) return NextResponse.json({ error: { message: 'স্বয়ংক্রিয় আপডেট কনফিগার করা হয়নি।' } }, { status: 503 });
  try {
    const response = await fetch(apiUrl('/api/v1/pipeline/refresh'), {
      method: 'POST', headers: { 'x-api-secret': secret }, cache: 'no-store',
      signal: AbortSignal.timeout(90000), redirect: 'error',
    });
    if (!response.ok) throw new Error('Refresh unavailable');
    return NextResponse.json(readerRefresh.parse(await response.json()), {
      status: response.status, headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json({ error: { message: 'স্বয়ংক্রিয় আপডেট শুরু করা যায়নি। একটু পরে আবার চেষ্টা করুন।' } }, { status: 502 });
  }
}
