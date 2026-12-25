import type { ErrorHandler } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

export class AppError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const errorMiddleware: ErrorHandler = (error, context) => {
  if (error instanceof AppError) {
    return context.json({ error: { code: error.code, message: error.message } }, error.status);
  }

  console.error('Request failed', {
    method: context.req.method,
    path: context.req.path,
    errorType: error.name,
  });
  return context.json({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' } }, 500);
};

export function isDuplicateKey(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '23505';
}
