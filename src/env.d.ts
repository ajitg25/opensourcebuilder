/// <reference path="../.astro/types.d.ts" />
/// <reference types="@cloudflare/workers-types" />

import type { Runtime } from '@astrojs/cloudflare';

export interface Env {
  DATABASE_URL?: string;
  DATABASE_URL_UNPOOLED?: string;
  NEON_BRANCH?: string;
  NEON_BRANCH_ID?: string;
  NEON_AI_GATEWAY_BASE_URL?: string;
  NEON_AI_GATEWAY_TOKEN?: string;
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  GITHUB_TOKEN?: string;
  ADMIN_GITHUB_LOGINS?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
}

declare global {
  namespace App {
    interface Locals extends Runtime<Env> {}
  }
}
