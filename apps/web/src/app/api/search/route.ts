import { newsQuerySchema } from '@dorpon/shared';
import { fetchNews } from '@/lib/api-client';

export async function GET(request: Request) {
  const q = newsQuerySchema.shape.q.safeParse(new URL(request.url).searchParams.get('q'));
  if (!q.success || !q.data) return new Response(null, { status: 400 });
  try {
    const { articles } = await fetchNews(undefined, 1, undefined, q.data);
    return Response.json(articles.slice(0, 5).map(({ id, title, category }) => ({ id, title, category })));
  } catch {
    return new Response(null, { status: 503 });
  }
}
