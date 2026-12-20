import { and, eq, gte, sql } from 'drizzle-orm';
import { getDb, schema } from '../../../src/db';
import { refreshRepoFromGitHub } from '../../../src/lib/github';
import { computeTrendingScore, isTrustedGitHubAccount } from '../../../src/lib/ranking';

export interface CronEnv {
  DATABASE_URL: string;
  GITHUB_TOKEN?: string;
}

async function runHalfHourlyRefresh(env: CronEnv) {
  const db = getDb(env.DATABASE_URL);
  const thirtyMinsAgo = new Date(Date.now() - 30 * 60_000);
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000);

  // 1. Refresh stale snapshots (10 concurrent per batch, stop if rate limit < 500)
  const stale = await db
    .select({
      listing: schema.listings,
      snapshot: schema.repoSnapshots,
    })
    .from(schema.listings)
    .leftJoin(schema.repoSnapshots, eq(schema.listings.id, schema.repoSnapshots.listingId))
    .where(
      and(
        eq(schema.listings.status, 'live'),
        eq(schema.listings.isPrivate, false),
        sql`(${schema.repoSnapshots.fetchedAt} is null or ${schema.repoSnapshots.fetchedAt} < ${thirtyMinsAgo})`
      )
    )
    .limit(100);

  let stopEarly = false;
  for (let i = 0; i < stale.length && !stopEarly; i += 10) {
    const batch = stale.slice(i, i + 10);
    await Promise.all(
      batch.map(async ({ listing, snapshot }) => {
        try {
          const res = await refreshRepoFromGitHub(listing.fullName, {
            token: env.GITHUB_TOKEN,
            etag: snapshot?.etag,
            issuesEtag: snapshot?.issuesEtag,
          });

          if (res.rateLimitRemaining !== null && res.rateLimitRemaining < 500) {
            stopEarly = true;
          }

          if (res.deletedOrPrivate) {
            await db
              .update(schema.listings)
              .set({ status: 'hidden' })
              .where(eq(schema.listings.id, listing.id));
            return;
          }

          const now = new Date();
          if (res.repoData) {
            if (res.repoData.archived) {
              await db
                .update(schema.listings)
                .set({ status: 'hidden' })
                .where(eq(schema.listings.id, listing.id));
            }
            await db
              .insert(schema.repoSnapshots)
              .values({
                listingId: listing.id,
                stars: res.repoData.stars,
                forks: res.repoData.forks,
                language: res.repoData.language,
                licenseName: res.repoData.licenseName,
                lastCommitAt: new Date(res.repoData.lastCommitAt),
                archived: res.repoData.archived,
                etag: res.repoData.etag,
                issuesEtag: res.issuesEtag ?? snapshot?.issuesEtag ?? null,
                fetchedAt: now,
                fetchError: null,
              })
              .onConflictDoUpdate({
                target: schema.repoSnapshots.listingId,
                set: {
                  stars: res.repoData.stars,
                  forks: res.repoData.forks,
                  language: res.repoData.language,
                  licenseName: res.repoData.licenseName,
                  lastCommitAt: new Date(res.repoData.lastCommitAt),
                  archived: res.repoData.archived,
                  etag: res.repoData.etag,
                  issuesEtag: res.issuesEtag ?? snapshot?.issuesEtag ?? null,
                  fetchedAt: now,
                  fetchError: null,
                },
              });
          } else {
            await db
              .update(schema.repoSnapshots)
              .set({ fetchedAt: now, fetchError: null })
              .where(eq(schema.repoSnapshots.listingId, listing.id));
          }

          if (!res.itemsNotModified && res.items) {
            const openIssuesCount = res.items.filter((x) => x.kind === 'issue').length;
            const openPrsCount = res.items.filter((x) => x.kind === 'pr').length;
            await db
              .update(schema.repoSnapshots)
              .set({ openIssuesCount, openPrsCount, issuesEtag: res.issuesEtag })
              .where(eq(schema.repoSnapshots.listingId, listing.id));

            await db.delete(schema.repoItems).where(eq(schema.repoItems.listingId, listing.id));
            if (res.items.length > 0) {
              await db.insert(schema.repoItems).values(
                res.items.map((item) => ({
                  listingId: listing.id,
                  kind: item.kind,
                  number: item.number,
                  title: item.title,
                  url: item.url,
                  authorLogin: item.authorLogin,
                  labels: item.labels,
                  comments: item.comments,
                  createdAt: new Date(item.createdAt),
                  updatedAt: new Date(item.updatedAt),
                  draft: item.draft,
                  needsReview: item.needsReview,
                }))
              );
            }
          }
        } catch (err) {
          await db
            .update(schema.repoSnapshots)
            .set({ fetchError: err instanceof Error ? err.message : 'Refresh failed' })
            .where(eq(schema.repoSnapshots.listingId, listing.id));
        }
      })
    );
  }

  // 2. Recompute trending scores for all live listings
  const liveRows = await db
    .select({
      listing: schema.listings,
      snapshot: schema.repoSnapshots,
    })
    .from(schema.listings)
    .leftJoin(schema.repoSnapshots, eq(schema.listings.id, schema.repoSnapshots.listingId))
    .where(eq(schema.listings.status, 'live'));

  for (const { listing, snapshot } of liveRows) {
    const [recent] = await db
      .select({
        trustedRecent: sql<number>`coalesce(sum(${schema.votes.weight}), 0)::int`,
      })
      .from(schema.votes)
      .where(and(eq(schema.votes.listingId, listing.id), gte(schema.votes.createdAt, thirtyDaysAgo)));

    const newScore = computeTrendingScore({
      trustedVotesLast30d: recent?.trustedRecent ?? 0,
      createdAt: listing.createdAt,
      lastCommitAt: snapshot?.lastCommitAt ?? null,
      stuckOnUpdatedAt: listing.stuckOnUpdatedAt,
    });

    await db.update(schema.listings).set({ score: newScore }).where(eq(schema.listings.id, listing.id));
  }
}

async function runDailyMaintenance(env: CronEnv) {
  const db = getDb(env.DATABASE_URL);
  const now = new Date();
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000);
  const sixtyDaysAgo = new Date(Date.now() - 60 * 86_400_000);
  const oneTwentyDaysAgo = new Date(Date.now() - 120 * 86_400_000);
  const sevenDaysAhead = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  const todayStr = now.toISOString().slice(0, 10);

  // 1. Re-run trust checks older than 30 days
  const usersToCheck = await db
    .select()
    .from(schema.user)
    .where(sql`${schema.user.trustCheckedAt} is null or ${schema.user.trustCheckedAt} < ${thirtyDaysAgo}`)
    .limit(100);

  for (const u of usersToCheck) {
    if (!u.githubLogin) continue;
    try {
      const res = await fetch(`https://api.github.com/users/${u.githubLogin}`, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'open-source.pages.dev',
          ...(env.GITHUB_TOKEN ? { Authorization: `Bearer ${env.GITHUB_TOKEN}` } : {}),
        },
      });
      if (!res.ok) continue;
      const gh = (await res.json()) as {
        created_at: string;
        public_repos: number;
        followers: number;
      };
      const trusted = isTrustedGitHubAccount({
        ghCreatedAt: gh.created_at,
        publicRepos: gh.public_repos,
        followers: gh.followers,
      });
      await db
        .update(schema.user)
        .set({
          ghCreatedAt: new Date(gh.created_at),
          publicRepos: gh.public_repos,
          followers: gh.followers,
          trusted,
          trustCheckedAt: now,
        })
        .where(eq(schema.user.id, u.id));
    } catch {
      // ignore transient network errors
    }
  }

  // 2. Flag 60-day inactive and auto-hide 120-day inactive listings
  const liveListings = await db
    .select({ listing: schema.listings, snapshot: schema.repoSnapshots })
    .from(schema.listings)
    .leftJoin(schema.repoSnapshots, eq(schema.listings.id, schema.repoSnapshots.listingId))
    .where(eq(schema.listings.status, 'live'));

  for (const { listing, snapshot } of liveListings) {
    const latestActivityMs = Math.max(
      listing.stuckOnUpdatedAt.getTime(),
      snapshot?.lastCommitAt?.getTime() ?? 0
    );
    if (latestActivityMs < oneTwentyDaysAgo.getTime()) {
      await db
        .update(schema.listings)
        .set({ status: 'hidden', inactiveFlag: true })
        .where(eq(schema.listings.id, listing.id));
    } else if (latestActivityMs < sixtyDaysAgo.getTime()) {
      await db
        .update(schema.listings)
        .set({ inactiveFlag: true })
        .where(eq(schema.listings.id, listing.id));
    }
  }

  // 3. Flip past-deadline programs to closed; flag stale/closing programs for re-check
  await db
    .update(schema.programs)
    .set({ status: 'closed' })
    .where(and(sql`${schema.programs.deadline} < ${todayStr}`, eq(schema.programs.status, 'open')));

  await db
    .update(schema.programs)
    .set({ needsRecheck: true })
    .where(
      sql`${schema.programs.lastCheckedAt} < ${thirtyDaysAgo} or (${schema.programs.deadline} is not null and ${schema.programs.deadline} <= ${sevenDaysAhead})`
    );
}

export default {
  async scheduled(event: ScheduledEvent, env: CronEnv) {
    if (!env.DATABASE_URL) return;
    if (event.cron === '0 3 * * *') {
      await runDailyMaintenance(env);
    } else {
      await runHalfHourlyRefresh(env);
    }
  },
};
