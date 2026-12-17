import type { Env } from '@/env';

function readProcessEnv(key: keyof Env): string | undefined {
  if (typeof process !== 'undefined' && process.env && process.env[key]) {
    return process.env[key];
  }
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  if (metaEnv && metaEnv[key]) {
    return metaEnv[key];
  }
  return undefined;
}

export function resolveEnv(runtimeEnv?: Env): Env {
  const keys: Array<keyof Env> = [
    'DATABASE_URL',
    'DATABASE_URL_UNPOOLED',
    'NEON_BRANCH',
    'NEON_BRANCH_ID',
    'NEON_AI_GATEWAY_BASE_URL',
    'NEON_AI_GATEWAY_TOKEN',
    'BETTER_AUTH_SECRET',
    'BETTER_AUTH_URL',
    'GITHUB_CLIENT_ID',
    'GITHUB_CLIENT_SECRET',
    'GITHUB_TOKEN',
    'ADMIN_GITHUB_LOGINS',
    'TURNSTILE_SITE_KEY',
    'TURNSTILE_SECRET_KEY',
  ];

  const merged: Env = {};
  for (const key of keys) {
    const val = runtimeEnv?.[key] || readProcessEnv(key);
    if (val) merged[key] = val;
  }
  return merged;
}
