import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { databaseIsConnected } from './config/db.js';
import type { AppEnv } from './config/env.js';
import { mountMcp } from './mcp/mcp.route.js';
import { AppError, errorMiddleware } from './middleware/error.middleware.js';
import { newsRoutes } from './routes/news.route.js';
import { pipelineRoutes } from './routes/pipeline.route.js';
import type { NewsPipeline } from './services/ai-pipeline.service.js';

export function createApp(env: AppEnv, pipeline: NewsPipeline) {
  const app = new Hono();
  app.use('*', secureHeaders());
  app.use('/api/v1/*', cors({
    origin: (origin) => env.CORS_ORIGINS.includes(origin) ? origin : undefined,
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'X-Api-Secret'],
    maxAge: 600,
  }));
  app.use('/mcp', cors({
    origin: (origin) => env.CORS_ORIGINS.includes(origin) ? origin : undefined,
    allowMethods: ['POST', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'MCP-Protocol-Version', 'X-Api-Secret'],
    maxAge: 600,
  }));
  app.onError(errorMiddleware);
  app.notFound((context) => context.json({
    error: { code: 'NOT_FOUND', message: 'Endpoint not found' },
  }, 404));

  app.get('/health', async (context) => {
    context.header('Cache-Control', 'no-store');
    const revision = process.env.RENDER_GIT_COMMIT;
    if (revision && /^[a-f0-9]{40}$/i.test(revision)) context.header('X-Revision', revision.slice(0, 12));
    if (!await databaseIsConnected()) throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Database unavailable');
    return context.json({ status: 'ok' });
  });
  app.route('/api/v1/news', newsRoutes);
  app.route('/api/v1/pipeline', pipelineRoutes(pipeline, env.API_SECRET));
  mountMcp(app, env, pipeline);
  return app;
}
