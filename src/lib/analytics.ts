import { sql } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import type { Env } from '@/env';

const BOTS = /bot|crawl|spider|preview|monitor|curl|wget|headless/i;

const today = () => new Date().toISOString().slice(0, 10);

export async function recordVisit(env: Env, request: Request): Promise<void> {
  const agent = request.headers.get('user-agent') ?? '';
  // Local development shares the live database, so your own testing is not counted.
  const local = ['localhost', '127.0.0.1'].includes(new URL(request.url).hostname);
  if (local || !env.DATABASE_URL || !agent || BOTS.test(agent)) return;

  const day = today();
  const ip = request.headers.get('cf-connecting-ip') ?? '';
  // The day is part of the hash, so a visitor cannot be followed from one day to the next.
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${day}|${ip}|${agent}|${env.BETTER_AUTH_SECRET ?? ''}`)
  );
  const visitor = [...new Uint8Array(bytes).slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');

  await getDb(env.DATABASE_URL)
    .insert(schema.pageVisits)
    .values({ day, visitor })
    .onConflictDoUpdate({
      target: [schema.pageVisits.day, schema.pageVisits.visitor],
      set: { views: sql`${schema.pageVisits.views} + 1` },
    });
}

export interface Analytics {
  visitorsToday: number;
  visitors7d: number;
  visitors30d: number;
  views30d: number;
  signedUpUsers: number;
  newUsers7d: number;
  daily: Array<{ day: string; visitors: number; views: number }>;
}

/** Returns null until the page_visits table exists. */
export async function getAnalytics(env: Env): Promise<Analytics | null> {
  if (!env.DATABASE_URL) return null;
  const db = getDb(env.DATABASE_URL);
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

  try {
    const daily = await db
      .select({
        day: schema.pageVisits.day,
        visitors: sql<number>`count(*)::int`,
        views: sql<number>`sum(${schema.pageVisits.views})::int`,
      })
      .from(schema.pageVisits)
      .where(sql`${schema.pageVisits.day} >= ${daysAgo(29)}`)
      .groupBy(schema.pageVisits.day)
      .orderBy(schema.pageVisits.day);

    // Guests are stored in the user table too, so count GitHub accounts only.
    const [users] = await db
      .select({
        total: sql<number>`count(*)::int`,
        recent: sql<number>`count(*) filter (where ${schema.user.createdAt} >= ${daysAgo(6)})::int`,
      })
      .from(schema.user)
      .where(sql`${schema.user.id} not like 'guest\\_%' and ${schema.user.id} not like 'seed-%'`);

    const since = (day: string) => daily.filter((d) => d.day >= day);
    const sum = (rows: typeof daily, key: 'visitors' | 'views') => rows.reduce((n, r) => n + r[key], 0);

    return {
      visitorsToday: sum(since(today()), 'visitors'),
      visitors7d: sum(since(daysAgo(6)), 'visitors'),
      visitors30d: sum(daily, 'visitors'),
      views30d: sum(daily, 'views'),
      signedUpUsers: users?.total ?? 0,
      newUsers7d: users?.recent ?? 0,
      daily: daily.slice(-14),
    };
  } catch {
    return null;
  }
}
