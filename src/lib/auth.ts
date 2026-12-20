import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { getDb, schema } from '@/db';
import type { Env } from '@/env';
import { isTrustedGitHubAccount } from './ranking';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  githubId: number | null;
  githubLogin: string | null;
  xHandle: string | null;
  avatarUrl: string | null;
  trusted: boolean;
  role: 'user' | 'admin';
  bannedAt: Date | null;
}

export function isAuthConfigured(env?: Env): boolean {
  return Boolean(
    env?.DATABASE_URL && env?.GITHUB_CLIENT_ID && env?.GITHUB_CLIENT_SECRET && env?.BETTER_AUTH_SECRET
  );
}

export function createAuth(env: Env, originUrl?: string) {
  if (!env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required to initialize Better Auth');
  }

  const db = getDb(env.DATABASE_URL);
  const adminLogins = new Set(
    (env.ADMIN_GITHUB_LOGINS ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );

  return betterAuth({
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema,
    }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL || originUrl || 'https://opensourcebuilder.pages.dev',
    trustedOrigins: [
      'http://localhost:4321',
      'http://localhost:8788',
      'https://opensourcebuilder.pages.dev',
      ...(env.BETTER_AUTH_URL ? [env.BETTER_AUTH_URL] : []),
    ],
    advanced: {
      ipAddress: {
        ipAddressHeaders: ['cf-connecting-ip', 'x-forwarded-for'],
      },
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: 'lax',
      },
    },
    user: {
      additionalFields: {
        githubId: { type: 'number', required: false, fieldName: 'github_id' },
        githubLogin: { type: 'string', required: false, fieldName: 'github_login' },
        xHandle: { type: 'string', required: false, fieldName: 'x_handle' },
        avatarUrl: { type: 'string', required: false, fieldName: 'avatar_url' },
        ghCreatedAt: { type: 'date', required: false, fieldName: 'gh_created_at' },
        publicRepos: { type: 'number', required: false, defaultValue: 0, fieldName: 'public_repos' },
        followers: { type: 'number', required: false, defaultValue: 0, fieldName: 'followers' },
        trusted: { type: 'boolean', required: false, defaultValue: false, fieldName: 'trusted' },
        trustCheckedAt: { type: 'date', required: false, fieldName: 'trust_checked_at' },
        role: { type: 'string', required: false, defaultValue: 'user', fieldName: 'role' },
        bannedAt: { type: 'date', required: false, fieldName: 'banned_at' },
      },
    },
    socialProviders: {
      github: {
        clientId: env.GITHUB_CLIENT_ID ?? '',
        clientSecret: env.GITHUB_CLIENT_SECRET ?? '',
        scope: ['read:user', 'user:email'],
        mapProfileToUser: (profile) => {
          const raw = profile as unknown as {
            id?: number;
            login?: string;
            avatar_url?: string;
            created_at?: string;
            public_repos?: number;
            followers?: number;
          };
          const ghCreatedAt = raw.created_at ? new Date(raw.created_at) : null;
          const publicRepos = Number(raw.public_repos ?? 0);
          const followers = Number(raw.followers ?? 0);
          const login = raw.login ?? '';
          const trusted = isTrustedGitHubAccount({ ghCreatedAt, publicRepos, followers });
          const role = adminLogins.has(login.toLowerCase()) ? 'admin' : 'user';

          return {
            githubId: raw.id ?? null,
            githubLogin: login || null,
            avatarUrl: raw.avatar_url ?? null,
            ghCreatedAt,
            publicRepos,
            followers,
            trusted,
            trustCheckedAt: new Date(),
            role,
          };
        },
      },
    },
  });
}

export async function getSessionUser(request: Request, env?: Env): Promise<SessionUser | null> {
  if (!env || !isAuthConfigured(env)) return null;
  try {
    const url = new URL(request.url);
    const auth = createAuth(env, url.origin);
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return null;
    const u = session.user as unknown as SessionUser;
    if (u.bannedAt) return null;
    return u;
  } catch {
    return null;
  }
}

export function readCookieValue(request: Request, name: string): string | null {
  const header = request.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export async function ensureGuestUser(
  env: Env,
  guestId: string,
  githubHandle?: string | null,
  xHandle?: string | null
): Promise<string> {
  if (!env.DATABASE_URL) return guestId;
  const db = getDb(env.DATABASE_URL);
  const cleanHandle = githubHandle?.trim().replace(/^@/, '') || null;
  const login = cleanHandle || 'community-builder';
  const normalizedX = xHandle?.trim().replace(/^@/, '') || null;

  await db
    .insert(schema.user)
    .values({
      id: guestId,
      name: login,
      email: `${guestId}@guest.opensourcebuilder.pages.dev`,
      emailVerified: false,
      githubLogin: login,
      xHandle: normalizedX,
      avatarUrl: cleanHandle
        ? `https://github.com/${cleanHandle}.png`
        : 'https://avatars.githubusercontent.com/u/9919?v=4',
      trusted: true,
      role: 'user',
    })
    .onConflictDoNothing({ target: schema.user.id });

  return guestId;
}
