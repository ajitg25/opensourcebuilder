import { defineMiddleware } from 'astro:middleware';
import { recordVisit } from './lib/analytics';
import { resolveEnv } from './lib/env';

export const onRequest = defineMiddleware(async (context, next) => {
  const response = await next();
  const { pathname } = context.url;

  // Count real page views only: not the API, the admin page, assets or errors.
  if (
    context.request.method === 'GET' &&
    !pathname.startsWith('/api') &&
    pathname !== '/admin' &&
    response.status === 200 &&
    response.headers.get('content-type')?.includes('text/html')
  ) {
    const runtime = context.locals.runtime;
    const task = recordVisit(resolveEnv(runtime?.env), context.request).catch(() => {});
    // Finish after the page is sent, so counting never slows a visitor down.
    runtime?.ctx?.waitUntil(task);
  }

  return response;
});
