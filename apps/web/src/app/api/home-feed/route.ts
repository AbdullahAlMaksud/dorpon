import { newsQuerySchema } from '@dorpon/shared';
import { fetchNews } from '@/lib/api-client';

export const maxDuration = 120;

export async function GET(request: Request) {
  const page = newsQuerySchema.shape.page.safeParse(Number(new URL(request.url).searchParams.get('page')));
  if (!page.success || page.data < 2) return new Response(null, { status: 400 });
  try {
    const { articles, hasMore } = await fetchNews(undefined, page.data);
    return Response.json({ articles, hasMore, page: page.data });
  } catch {
    return new Response(null, { status: 503 });
  }
}
