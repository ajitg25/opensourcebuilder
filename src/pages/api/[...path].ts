import type { APIRoute } from 'astro';
import { handleApiRequest } from '@/api/app';
import { resolveEnv } from '@/lib/env';

export const ALL: APIRoute = async ({ request, locals }) => {
  const env = resolveEnv(locals.runtime?.env);
  return handleApiRequest(request, env);
};
