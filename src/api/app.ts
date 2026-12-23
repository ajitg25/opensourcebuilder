import { Hono, type Context } from 'hono';
import { and, eq, gte, sql } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import type { Env } from '@/env';
import {
  createAuth,
  ensureGuestUser,
  getSessionUser,
  isAdminUser,
  isAuthConfigured,
  readCookieValue,
  type SessionUser,
} from '@/lib/auth';
import {
  checkRepoForSubmit,
  listUserPublicRepos,
  parseGitHubRepoInput,
} from '@/lib/github';
import { computeTrendingScore, normalizeXHandle, shouldHoldForModeration } from '@/lib/ranking';
import type { HelpType, ProgramAudience, ProgramKind, ProgramStatus } from '@/db/schema';
import { getProgramsList } from '@/lib/data';
import { callNeonGatewayModel, isAiGatewayConfigured, listBranchModels } from '@/lib/ai';

type Variables = {
  env: Env;
  user: SessionUser | null;
};

export const apiApp = new Hono<{ Variables: Variables }>().basePath('/api');

apiApp.use('*', async (c, next) => {
  const bindings = (c.env ?? {}) as { __os_env?: Env; __os_user?: SessionUser | null };
  c.set('env', bindings.__os_env ?? {});
  c.set('user', bindings.__os_user ?? null);
  await next();
});

async function getUserGitHubToken(env: Env, userId: string): Promise<string | null> {
  if (!env.DATABASE_URL) return null;
  const db = getDb(env.DATABASE_URL);
  const rows = await db
    .select({ accessToken: schema.account.accessToken })
    .from(schema.account)
    .where(and(eq(schema.account.userId, userId), eq(schema.account.providerId, 'github')))
    .limit(1);
  return rows[0]?.accessToken ?? null;
}

async function resolveActor(
  c: Context<{ Variables: Variables }>,
  githubHandle?: string | null,
  xHandle?: string | null
): Promise<{
  userId: string;
  trusted: boolean;
  login: string | null;
  token: string | null;
  isGuest: boolean;
} | null> {
  const user = c.get('user');
  const env = c.get('env');
  if (user) {
    return {
      userId: user.id,
      trusted: true,
      login: user.githubLogin,
      token: await getUserGitHubToken(env, user.id),
      isGuest: false,
    };
  }
  if (isAuthConfigured(env)) return null;

  let guestId = readCookieValue(c.req.raw, 'os_voter_id');
  if (!guestId || !/^guest_[a-zA-Z0-9_-]{8,64}$/.test(guestId)) {
    guestId = `guest_${crypto.randomUUID()}`;
    c.header('Set-Cookie', `os_voter_id=${guestId}; Path=/; Max-Age=31536000; SameSite=Lax; HttpOnly`);
  }
  await ensureGuestUser(env, guestId, githubHandle, normalizeXHandle(xHandle));
  return {
    userId: guestId,
    trusted: true,
    login: githubHandle?.trim().replace(/^@/, '') || 'community-builder',
    token: env.GITHUB_TOKEN ?? null,
    isGuest: true,
  };
}

apiApp.all('/auth/*', async (c) => {
  const env = c.get('env');
  if (!isAuthConfigured(env)) {
    return c.json(
      {
        error:
          'GitHub sign-in is not configured yet. Set DATABASE_URL, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, and BETTER_AUTH_SECRET.',
      },
      503
    );
  }
  const url = new URL(c.req.url);
  const auth = createAuth(env, url.origin);
  return auth.handler(c.req.raw);
});

apiApp.get('/health', async (c) => {
  const env = c.get('env');
  let dbConnected = false;
  let programsCount = 0;
  let listingsCount = 0;
  let dbError: string | null = null;

  if (env.DATABASE_URL) {
    try {
      const db = getDb(env.DATABASE_URL);
      const [progRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.programs);
      const [listRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.listings);
      dbConnected = true;
      programsCount = progRow?.count ?? 0;
      listingsCount = listRow?.count ?? 0;
    } catch (err) {
      dbError = err instanceof Error ? err.message : 'Database connection failed';
    }
  }

  return c.json({
    ok: dbConnected || !env.DATABASE_URL,
    dbConfigured: Boolean(env.DATABASE_URL),
    dbConnected,
    dbError,
    branch: env.NEON_BRANCH ?? null,
    programsCount,
    listingsCount,
    aiGatewayConfigured: isAiGatewayConfigured(env),
    authConfigured: isAuthConfigured(env),
  });
});

apiApp.get('/ai/models', async (c) => {
  const env = c.get('env');
  const result = await listBranchModels(env);
  return c.json(result, result.ok ? 200 : result.status === 503 ? 503 : 200);
});

apiApp.post('/ai/draft-help', async (c) => {
  const env = c.get('env');
  const body = (await c.req.json().catch(() => ({}))) as {
    repo?: string;
    stuckOn?: string;
    prompt?: string;
    modelId?: string;
  };

  const userPrompt =
    body.prompt?.trim() ||
    `Rewrite this open-source builder's "what I'm stuck on" note into 2 crisp, welcoming sentences for contributors (under 400 chars):\nRepo: ${body.repo ?? 'side-project'}\nNote: ${body.stuckOn ?? 'Need help reviewing open PRs and issues.'}`;

  const result = await callNeonGatewayModel(env, {
    prompt: userPrompt,
    modelId: body.modelId,
  });

  if (!result.ok) {
    return c.json(result, 502);
  }
  return c.json(result);
});

apiApp.get('/programs.json', async (c) => {
  const env = c.get('env');
  const { programs } = await getProgramsList(env, { group: 'all' });
  return c.json({
    title: 'opensourcebuilder.pages.dev Programs Feed',
    updated_at: new Date().toISOString(),
    count: programs.length,
    programs,
  });
});

apiApp.get('/me', (c) => {
  const user = c.get('user');
  if (!user) return c.json({ user: null }, 200);
  return c.json({ user });
});

apiApp.patch('/me', async (c) => {
  const user = c.get('user');
  const env = c.get('env');
  if (!user) return c.json({ error: 'Sign in required' }, 401);
  if (!env.DATABASE_URL) return c.json({ error: 'Database not configured' }, 503);

  const body = (await c.req.json().catch(() => ({}))) as { xHandle?: string | null };
  const raw = typeof body.xHandle === 'string' ? body.xHandle.trim() : '';
  const xHandle = raw ? normalizeXHandle(raw) : null;
  if (raw && !xHandle) {
    return c.json({ error: 'Enter a valid X handle (1–15 letters, numbers, or underscores).' }, 400);
  }

  const db = getDb(env.DATABASE_URL);
  await db
    .update(schema.user)
    .set({ xHandle, updatedAt: new Date() })
    .where(eq(schema.user.id, user.id));

  return c.json({ ok: true, xHandle });
});

apiApp.delete('/me', async (c) => {
  const user = c.get('user');
  const env = c.get('env');
  if (!user) return c.json({ error: 'Sign in required' }, 401);
  if (!env.DATABASE_URL) return c.json({ error: 'Database not configured' }, 503);

  const db = getDb(env.DATABASE_URL);
  await db.delete(schema.user).where(eq(schema.user.id, user.id));
  return c.json({ ok: true });
});

apiApp.get('/me/repos', async (c) => {
  const user = c.get('user');
  const env = c.get('env');
  if (!user) return c.json({ error: 'Sign in required' }, 401);

  const token = await getUserGitHubToken(env, user.id);
  if (!token) return c.json({ error: 'GitHub token missing; please sign in again.' }, 401);

  const repos = await listUserPublicRepos(token);
  return c.json({ repos });
});

apiApp.post('/repos/check', async (c) => {
  const user = c.get('user');
  const env = c.get('env');
  if (!user && isAuthConfigured(env)) return c.json({ error: 'Sign in required' }, 401);

  const body = (await c.req.json().catch(() => ({}))) as { repo?: string };
  const parsed = parseGitHubRepoInput(body.repo ?? '');
  if (!parsed) {
    return c.json({ error: 'Enter a valid GitHub URL or owner/repo.' }, 400);
  }

  const token = user ? await getUserGitHubToken(env, user.id) : (env.GITHUB_TOKEN ?? null);
  const result = await checkRepoForSubmit(
    parsed.fullName,
    token,
    user?.githubLogin ?? null,
    !user
  );
  return c.json(result);
});

async function makePrivateRepoId(fullName: string): Promise<number> {
  const bytes = new TextEncoder().encode(`private:${fullName.toLowerCase()}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const view = new DataView(digest);
  const positive = view.getUint32(0, false) & 0x7fffffff;
  return -(positive || 1);
}

apiApp.post('/listings', async (c) => {
  const env = c.get('env');
  if (!env.DATABASE_URL) return c.json({ error: 'Database not configured' }, 503);

  const body = (await c.req.json().catch(() => ({}))) as {
    repo?: string;
    visibility?: 'public' | 'private';
    language?: string;
    githubHandle?: string;
    xHandle?: string;
    pitch?: string;
    stuckOn?: string;
    helpTypes?: HelpType[];
    tags?: string[];
    pinnedIssues?: number[];
  };

  const normalizedX = typeof body.xHandle === 'string' && body.xHandle.trim()
    ? normalizeXHandle(body.xHandle)
    : null;
  if (typeof body.xHandle === 'string' && body.xHandle.trim() && !normalizedX) {
    return c.json({ error: 'Enter a valid X handle (1–15 letters, numbers, or underscores).' }, 400);
  }

  const actor = await resolveActor(c, body.githubHandle, normalizedX);
  if (!actor) return c.json({ error: 'Sign in required' }, 401);

  const parsed = parseGitHubRepoInput(body.repo ?? '');
  if (!parsed) return c.json({ error: 'Enter a valid GitHub URL or owner/repo.' }, 400);

  const isPrivate = body.visibility === 'private';
  const pitch = (body.pitch ?? '').trim();
  const stuckOn = (body.stuckOn ?? '').trim();
  if (!pitch || pitch.length > 200) {
    return c.json({ error: 'Repository description is required and must be 200 characters or fewer.' }, 400);
  }
  if (!stuckOn || stuckOn.length > 500) {
    return c.json({ error: 'Stuck-on note is required and must be 500 characters or fewer.' }, 400);
  }

  const helpTypes = Array.isArray(body.helpTypes) ? body.helpTypes.slice(0, 7) : [];
  if (helpTypes.length === 0) {
    return c.json({ error: 'Pick at least one help type.' }, 400);
  }

  const tags = (Array.isArray(body.tags) ? body.tags : [])
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 5);

  const db = getDb(env.DATABASE_URL);

  if (!normalizedX) {
    if (actor.isGuest) {
      return c.json({ error: 'Your X (Twitter) handle is required so collaborators can reach out.' }, 400);
    }
    const existingUser = await db
      .select({ xHandle: schema.user.xHandle })
      .from(schema.user)
      .where(eq(schema.user.id, actor.userId))
      .limit(1);
    if (!existingUser[0]?.xHandle) {
      return c.json({ error: 'Your X (Twitter) handle is required so collaborators can reach out.' }, 400);
    }
  } else {
    await db
      .update(schema.user)
      .set({ xHandle: normalizedX, updatedAt: new Date() })
      .where(eq(schema.user.id, actor.userId));
  }

  if (!actor.isGuest) {
    // Max 3 active listings per user
    const activeCountRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.listings)
      .where(
        and(
          eq(schema.listings.ownerUserId, actor.userId),
          sql`${schema.listings.status} IN ('pending', 'live', 'hidden')`
        )
      );
    if ((activeCountRows[0]?.count ?? 0) >= 3) {
      return c.json({ error: 'You can have at most 3 active repo listings.' }, 400);
    }
  }

  const now = new Date();
  let repoId: number;
  let fullName = parsed.fullName;
  let stars = 0;
  let forks = 0;
  let language: string | null = (body.language ?? '').trim().slice(0, 40) || null;
  let licenseSpdx: string | null = null;
  let pushedAtIso = now.toISOString();
  let archived = false;
  let etag: string | null = null;
  let items: Array<{
    kind: 'issue' | 'pr';
    number: number;
    title: string;
    url: string;
    authorLogin: string;
    labels: string[];
    comments: number;
    createdAt: string;
    updatedAt: string;
    draft: boolean;
    needsReview: boolean;
  }> = [];
  let repoCreatedAt: string | undefined;
  let hasReadme: boolean | undefined;

  if (isPrivate) {
    repoId = await makePrivateRepoId(fullName);
  } else {
    const check = await checkRepoForSubmit(
      parsed.fullName,
      actor.token,
      actor.login,
      actor.isGuest
    );
    if (!check.ok || !check.repo) {
      return c.json(
        {
          error: check.error ?? 'Repository did not pass eligibility checks.',
          checks: check.checks,
          notAccessibleOrPrivate: check.notAccessibleOrPrivate ?? false,
        },
        400
      );
    }
    repoId = check.repo.id;
    fullName = check.repo.fullName;
    stars = check.repo.stars;
    forks = check.repo.forks;
    language = check.repo.language;
    licenseSpdx = check.repo.licenseSpdx;
    pushedAtIso = check.repo.pushedAt;
    archived = check.repo.archived;
    etag = check.repo.etag;
    items = check.items;
    repoCreatedAt = check.repo.createdAt;
    hasReadme = check.repo.hasReadme;
  }

  // Check duplicate / 30-day re-list block
  const existing = await db
    .select()
    .from(schema.listings)
    .where(eq(schema.listings.ghRepoId, repoId))
    .limit(1);

  if (existing.length > 0) {
    const prev = existing[0];
    if (prev.status !== 'removed') {
      return c.json({ error: 'This repository is already listed on the board.' }, 409);
    }
    const thirtyDaysAgo = Date.now() - 30 * 86_400_000;
    if (prev.removedAt && prev.removedAt.getTime() > thirtyDaysAgo) {
      return c.json({ error: 'Removed repositories cannot be re-listed for 30 days.' }, 400);
    }
  }

  const modCheck = shouldHoldForModeration({
    pitch,
    stuckOn,
    repoCreatedAt,
    hasReadme,
  });

  const autoApprove = !modCheck.hold;
  const status = autoApprove ? 'live' : 'pending';
  const initialScore = computeTrendingScore({
    trustedVotesLast30d: 0,
    createdAt: now,
    lastCommitAt: pushedAtIso,
    stuckOnUpdatedAt: now,
  });

  const [created] = await db
    .insert(schema.listings)
    .values({
      ownerUserId: actor.userId,
      ghRepoId: repoId,
      fullName,
      isPrivate,
      pitch,
      stuckOn,
      stuckOnUpdatedAt: now,
      helpTypes,
      status,
      score: initialScore,
      approvedAt: autoApprove ? now : null,
    })
    .onConflictDoUpdate({
      target: schema.listings.ghRepoId,
      set: {
        ownerUserId: actor.userId,
        fullName,
        isPrivate,
        pitch,
        stuckOn,
        stuckOnUpdatedAt: now,
        helpTypes,
        status,
        score: initialScore,
        approvedAt: autoApprove ? now : null,
        removedAt: null,
      },
    })
    .returning();

  await db.delete(schema.listingTags).where(eq(schema.listingTags.listingId, created.id));
  if (tags.length > 0) {
    await db.insert(schema.listingTags).values(tags.map((tag) => ({ listingId: created.id, tag })));
  }

  const pinnedNums = isPrivate ? [] : (Array.isArray(body.pinnedIssues) ? body.pinnedIssues : []).slice(0, 3);
  await db.delete(schema.pinnedIssues).where(eq(schema.pinnedIssues.listingId, created.id));
  if (pinnedNums.length > 0) {
    await db.insert(schema.pinnedIssues).values(
      pinnedNums.map((num, idx) => ({
        listingId: created.id,
        ghIssueNumber: num,
        position: idx,
      }))
    );
  }

  const openIssuesCount = items.filter((i) => i.kind === 'issue').length;
  const openPrsCount = items.filter((i) => i.kind === 'pr').length;

  await db
    .insert(schema.repoSnapshots)
    .values({
      listingId: created.id,
      stars,
      forks,
      language,
      licenseName: licenseSpdx,
      openIssuesCount,
      openPrsCount,
      lastCommitAt: new Date(pushedAtIso),
      archived,
      etag,
      fetchedAt: now,
    })
    .onConflictDoUpdate({
      target: schema.repoSnapshots.listingId,
      set: {
        stars,
        forks,
        language,
        licenseName: licenseSpdx,
        openIssuesCount,
        openPrsCount,
        lastCommitAt: new Date(pushedAtIso),
        archived,
        etag,
        fetchedAt: now,
      },
    });

  await db.delete(schema.repoItems).where(eq(schema.repoItems.listingId, created.id));
  if (items.length > 0) {
    await db.insert(schema.repoItems).values(
      items.map((item) => ({
        listingId: created.id,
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

  return c.json({
    ok: true,
    status,
    fullName: created.fullName,
    moderationNote: modCheck.reason ?? null,
  });
});

apiApp.post('/listings/:id/vote', async (c) => {
  const env = c.get('env');
  if (!env.DATABASE_URL) return c.json({ error: 'Database not configured' }, 503);

  const actor = await resolveActor(c);
  if (!actor) return c.json({ error: 'Sign in required' }, 401);

  const listingId = Number(c.req.param('id'));
  if (!Number.isInteger(listingId)) return c.json({ error: 'Invalid listing ID' }, 400);

  const db = getDb(env.DATABASE_URL);
  const [listing] = await db
    .select()
    .from(schema.listings)
    .where(eq(schema.listings.id, listingId))
    .limit(1);

  if (!listing || listing.status !== 'live') {
    return c.json({ error: 'Listing not found' }, 404);
  }
  if (!actor.isGuest && listing.ownerUserId === actor.userId) {
    return c.json({ error: 'You cannot vote for your own repository.' }, 403);
  }

  const existing = await db
    .select()
    .from(schema.votes)
    .where(and(eq(schema.votes.userId, actor.userId), eq(schema.votes.listingId, listingId)))
    .limit(1);

  let voted = false;
  const voteBody = (await c.req.json().catch(() => ({}))) as { comment?: string };
  const voteComment =
    typeof voteBody.comment === 'string' && voteBody.comment.trim()
      ? voteBody.comment.trim().slice(0, 280)
      : null;

  if (existing.length > 0 && !voteComment) {
    await db
      .delete(schema.votes)
      .where(and(eq(schema.votes.userId, actor.userId), eq(schema.votes.listingId, listingId)));
    voted = false;
  } else if (existing.length > 0 && voteComment) {
    await db
      .update(schema.votes)
      .set({ comment: voteComment })
      .where(and(eq(schema.votes.userId, actor.userId), eq(schema.votes.listingId, listingId)));
    voted = true;
  } else {
    // Daily vote cap (30/day)
    const oneDayAgo = new Date(Date.now() - 86_400_000);
    const dayVotes = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.votes)
      .where(and(eq(schema.votes.userId, actor.userId), gte(schema.votes.createdAt, oneDayAgo)));
    if ((dayVotes[0]?.count ?? 0) >= 30) {
      return c.json({ error: 'Daily vote limit (30) reached.' }, 429);
    }

    await db.insert(schema.votes).values({
      userId: actor.userId,
      listingId,
      weight: 1,
      comment: voteComment,
    });
    voted = true;
  }

  const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000);
  const [counts] = await db
    .select({
      total: sql<number>`count(*)::int`,
      trustedTotal: sql<number>`coalesce(sum(${schema.votes.weight}), 0)::int`,
    })
    .from(schema.votes)
    .where(eq(schema.votes.listingId, listingId));

  const [recentCounts] = await db
    .select({
      trustedRecent: sql<number>`coalesce(sum(${schema.votes.weight}), 0)::int`,
    })
    .from(schema.votes)
    .where(and(eq(schema.votes.listingId, listingId), gte(schema.votes.createdAt, thirtyDaysAgo)));

  const [snapshot] = await db
    .select({ lastCommitAt: schema.repoSnapshots.lastCommitAt })
    .from(schema.repoSnapshots)
    .where(eq(schema.repoSnapshots.listingId, listingId))
    .limit(1);

  const newScore = computeTrendingScore({
    trustedVotesLast30d: recentCounts?.trustedRecent ?? 0,
    createdAt: listing.createdAt,
    lastCommitAt: snapshot?.lastCommitAt ?? null,
    stuckOnUpdatedAt: listing.stuckOnUpdatedAt,
  });

  // Check vote spike: >50% of votes in last 24h from accounts < 90 days old
  const oneDayAgo = new Date(Date.now() - 86_400_000);
  const ninetyDaysAgo = new Date(Date.now() - 90 * 86_400_000);
  const [spikeCheck] = await db
    .select({
      recentTotal: sql<number>`count(*)::int`,
      youngCount: sql<number>`count(*) filter (where ${schema.user.ghCreatedAt} > ${ninetyDaysAgo} or ${schema.user.ghCreatedAt} is null)::int`,
    })
    .from(schema.votes)
    .innerJoin(schema.user, eq(schema.votes.userId, schema.user.id))
    .where(and(eq(schema.votes.listingId, listingId), gte(schema.votes.createdAt, oneDayAgo)));

  const flaggedSpike =
    (spikeCheck?.recentTotal ?? 0) >= 6 &&
    (spikeCheck?.youngCount ?? 0) / (spikeCheck?.recentTotal ?? 1) > 0.5;

  await db
    .update(schema.listings)
    .set({
      voteCount: counts?.total ?? 0,
      trustedVoteCount: counts?.trustedTotal ?? 0,
      score: newScore,
      flaggedVoteSpike: flaggedSpike || listing.flaggedVoteSpike,
    })
    .where(eq(schema.listings.id, listingId));

  return c.json({
    ok: true,
    voted,
    voteCount: counts?.total ?? 0,
    trustedVoteCount: counts?.trustedTotal ?? 0,
  });
});

// Signed-in users own by account. While sign-in is off, the publisher's browser cookie is the owner.
function listingOwnerId(c: Context<{ Variables: Variables }>): string | null {
  const user = c.get('user');
  if (user) return user.id;
  if (isAuthConfigured(c.get('env'))) return null;
  const guest = readCookieValue(c.req.raw, 'os_voter_id');
  return guest && /^guest_[a-zA-Z0-9_-]{8,64}$/.test(guest) ? guest : null;
}

apiApp.patch('/listings/:id', async (c) => {
  const env = c.get('env');
  const ownerId = listingOwnerId(c);
  if (!ownerId) return c.json({ error: 'Sign in required' }, 401);
  if (!env.DATABASE_URL) return c.json({ error: 'Database not configured' }, 503);

  const listingId = Number(c.req.param('id'));
  const db = getDb(env.DATABASE_URL);
  const [listing] = await db
    .select()
    .from(schema.listings)
    .where(eq(schema.listings.id, listingId))
    .limit(1);

  if (!listing || listing.ownerUserId !== ownerId) {
    return c.json({ error: 'Not found' }, 404);
  }

  const body = (await c.req.json().catch(() => ({}))) as {
    stuckOn?: string;
    pitch?: string;
    status?: 'live' | 'hidden';
    helpTypes?: HelpType[];
    tags?: string[];
    xHandle?: string;
  };

  const updates: Partial<typeof schema.listings.$inferInsert> = {};
  if (typeof body.pitch === 'string') {
    const trimmed = body.pitch.trim();
    if (!trimmed || trimmed.length > 200) return c.json({ error: 'Invalid description' }, 400);
    updates.pitch = trimmed;
  }
  if (typeof body.stuckOn === 'string') {
    const trimmed = body.stuckOn.trim();
    if (!trimmed || trimmed.length > 500) return c.json({ error: 'Invalid stuck-on note' }, 400);
    updates.stuckOn = trimmed;
    updates.stuckOnUpdatedAt = new Date();
    updates.inactiveFlag = false;
  }
  if (body.status === 'live' || body.status === 'hidden') {
    if (listing.status === 'live' || listing.status === 'hidden') {
      updates.status = body.status;
    }
  }

  const allowedHelp: string[] = ['code', 'ai-credits', 'design', 'testing', 'docs', 'feedback', 'infra'];
  if (Array.isArray(body.helpTypes)) {
    const helpTypes = body.helpTypes.filter((t) => allowedHelp.includes(t));
    if (helpTypes.length === 0) return c.json({ error: 'Pick at least one help type.' }, 400);
    updates.helpTypes = helpTypes;
  }
  let xHandle: string | null = null;
  if (typeof body.xHandle === 'string') {
    xHandle = normalizeXHandle(body.xHandle);
    if (!xHandle) return c.json({ error: 'Enter a valid X handle (1–15 letters, numbers, or underscores).' }, 400);
  }

  if (Object.keys(updates).length > 0) {
    await db.update(schema.listings).set(updates).where(eq(schema.listings.id, listingId));
  }
  if (xHandle) {
    await db.update(schema.user).set({ xHandle, updatedAt: new Date() }).where(eq(schema.user.id, ownerId));
  }
  if (Array.isArray(body.tags)) {
    const tags = [...new Set(body.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean))].slice(0, 5);
    await db.delete(schema.listingTags).where(eq(schema.listingTags.listingId, listingId));
    if (tags.length > 0) {
      await db.insert(schema.listingTags).values(tags.map((tag) => ({ listingId, tag })));
    }
  }
  return c.json({ ok: true });
});

apiApp.delete('/listings/:id', async (c) => {
  const env = c.get('env');
  const ownerId = listingOwnerId(c);
  if (!ownerId) return c.json({ error: 'Sign in required' }, 401);
  if (!env.DATABASE_URL) return c.json({ error: 'Database not configured' }, 503);

  const listingId = Number(c.req.param('id'));
  const db = getDb(env.DATABASE_URL);
  const [listing] = await db
    .select()
    .from(schema.listings)
    .where(eq(schema.listings.id, listingId))
    .limit(1);

  if (!listing || listing.ownerUserId !== ownerId) {
    return c.json({ error: 'Not found' }, 404);
  }

  await db
    .update(schema.listings)
    .set({ status: 'removed', removedAt: new Date() })
    .where(eq(schema.listings.id, listingId));

  return c.json({ ok: true });
});

apiApp.post('/programs/suggest', async (c) => {
  const env = c.get('env');
  if (!env.DATABASE_URL) return c.json({ error: 'Database not configured' }, 503);

  const actor = await resolveActor(c);
  if (!actor) return c.json({ error: 'Sign in required' }, 401);

  const body = (await c.req.json().catch(() => ({}))) as {
    name?: string;
    url?: string;
    note?: string;
  };
  const name = (body.name ?? '').trim();
  const url = (body.url ?? '').trim();
  const note = (body.note ?? '').trim();
  if (!name || !url.startsWith('http')) {
    return c.json({ error: 'Program name and valid official URL are required.' }, 400);
  }

  const db = getDb(env.DATABASE_URL);
  await db.insert(schema.programSuggestions).values({
    userId: actor.userId,
    name,
    url,
    note,
  });
  return c.json({ ok: true });
});

apiApp.post('/programs/:id/outdated', async (c) => {
  const env = c.get('env');
  if (!env.DATABASE_URL) return c.json({ ok: true });

  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id)) return c.json({ error: 'Invalid program ID' }, 400);

  const db = getDb(env.DATABASE_URL);
  await db.update(schema.programs).set({ needsRecheck: true }).where(eq(schema.programs.id, id));
  const actor = await resolveActor(c);
  if (actor) {
    await db.insert(schema.reports).values({
      reporterUserId: actor.userId,
      targetType: 'program',
      targetId: String(id),
      reason: 'Reported as outdated',
    });
  }
  return c.json({ ok: true });
});

apiApp.post('/reports', async (c) => {
  const env = c.get('env');
  if (!env.DATABASE_URL) return c.json({ error: 'Database not configured' }, 503);

  const actor = await resolveActor(c);
  if (!actor) return c.json({ error: 'Sign in required' }, 401);

  const body = (await c.req.json().catch(() => ({}))) as {
    targetType?: 'listing' | 'program' | 'user';
    targetId?: string;
    reason?: string;
  };

  if (!body.targetType || !body.targetId || !body.reason?.trim()) {
    return c.json({ error: 'Target and reason are required.' }, 400);
  }

  const db = getDb(env.DATABASE_URL);
  await db.insert(schema.reports).values({
    reporterUserId: actor.userId,
    targetType: body.targetType,
    targetId: body.targetId,
    reason: body.reason.trim().slice(0, 300),
  });

  // Auto-hide listing if 3+ trusted users reported it
  if (body.targetType === 'listing') {
    const [countRow] = await db
      .select({ count: sql<number>`count(distinct ${schema.reports.reporterUserId})::int` })
      .from(schema.reports)
      .innerJoin(schema.user, eq(schema.reports.reporterUserId, schema.user.id))
      .where(
        and(
          eq(schema.reports.targetType, 'listing'),
          eq(schema.reports.targetId, body.targetId),
          eq(schema.reports.status, 'open'),
          eq(schema.user.trusted, true)
        )
      );
    if ((countRow?.count ?? 0) >= 3) {
      const listingId = Number(body.targetId);
      if (Number.isInteger(listingId)) {
        await db
          .update(schema.listings)
          .set({ status: 'hidden' })
          .where(eq(schema.listings.id, listingId));
      }
    }
  }

  return c.json({ ok: true });
});

// Admin routes
apiApp.post('/admin/listings/:id/decision', async (c) => {
  const user = c.get('user');
  const env = c.get('env');
  if (!user || !isAdminUser(user)) return c.json({ error: 'Forbidden' }, 403);
  if (!env.DATABASE_URL) return c.json({ error: 'Database not configured' }, 503);

  const id = Number(c.req.param('id'));
  const body = (await c.req.json().catch(() => ({}))) as { decision?: 'approve' | 'reject' };
  const db = getDb(env.DATABASE_URL);

  if (body.decision === 'approve') {
    await db
      .update(schema.listings)
      .set({ status: 'live', approvedAt: new Date() })
      .where(eq(schema.listings.id, id));
  } else {
    await db
      .update(schema.listings)
      .set({ status: 'removed', removedAt: new Date() })
      .where(eq(schema.listings.id, id));
  }

  await db.insert(schema.auditLog).values({
    adminUserId: user.id,
    action: `listing_${body.decision ?? 'reject'}`,
    targetType: 'listing',
    targetId: String(id),
    detail: {},
  });

  return c.json({ ok: true });
});

apiApp.post('/admin/suggestions/:id/decision', async (c) => {
  const user = c.get('user');
  const env = c.get('env');
  if (!user || !isAdminUser(user)) return c.json({ error: 'Forbidden' }, 403);
  if (!env.DATABASE_URL) return c.json({ error: 'Database not configured' }, 503);

  const id = Number(c.req.param('id'));
  const body = (await c.req.json().catch(() => ({}))) as { decision?: string };
  if (body.decision !== 'rejected') {
    return c.json({ error: 'Accept a suggestion by saving it as a program.' }, 400);
  }
  const db = getDb(env.DATABASE_URL);

  await db
    .update(schema.programSuggestions)
    .set({ status: 'rejected' })
    .where(eq(schema.programSuggestions.id, id));

  return c.json({ ok: true });
});

apiApp.post('/admin/reports/:id/decision', async (c) => {
  const user = c.get('user');
  const env = c.get('env');
  if (!user || !isAdminUser(user)) return c.json({ error: 'Forbidden' }, 403);
  if (!env.DATABASE_URL) return c.json({ error: 'Database not configured' }, 503);

  const id = Number(c.req.param('id'));
  const body = (await c.req.json().catch(() => ({}))) as { decision?: 'actioned' | 'dismissed' };
  const db = getDb(env.DATABASE_URL);

  await db
    .update(schema.reports)
    .set({ status: body.decision === 'actioned' ? 'actioned' : 'dismissed' })
    .where(eq(schema.reports.id, id));

  return c.json({ ok: true });
});

apiApp.post('/admin/programs/:id/checked', async (c) => {
  const user = c.get('user');
  const env = c.get('env');
  if (!user || !isAdminUser(user)) return c.json({ error: 'Forbidden' }, 403);
  if (!env.DATABASE_URL) return c.json({ error: 'Database not configured' }, 503);

  const id = Number(c.req.param('id'));
  const db = getDb(env.DATABASE_URL);
  await db
    .update(schema.programs)
    .set({
      lastCheckedAt: new Date(),
      checkedBy: user.githubLogin ?? user.name,
      needsRecheck: false,
    })
    .where(eq(schema.programs.id, id));

  return c.json({ ok: true });
});

apiApp.post('/admin/programs', async (c) => {
  const user = c.get('user');
  const env = c.get('env');
  if (!user || !isAdminUser(user)) return c.json({ error: 'Forbidden' }, 403);
  if (!env.DATABASE_URL) return c.json({ error: 'Database not configured' }, 503);

  const body = (await c.req.json().catch(() => ({}))) as {
    slug: string;
    name: string;
    company: string;
    kind: ProgramKind;
    audience: ProgramAudience[];
    benefits: string;
    eligibility: string;
    howToApply: string;
    applyUrl: string;
    sourceUrl: string;
    deadline?: string | null;
    status: ProgramStatus;
    notes?: string;
    suggestionId?: number;
  };

  if (!body.slug || !body.name || !body.company || !body.applyUrl) {
    return c.json({ error: 'Missing required program fields.' }, 400);
  }

  const db = getDb(env.DATABASE_URL);
  await db
    .insert(schema.programs)
    .values({
      slug: body.slug.trim().toLowerCase(),
      name: body.name.trim(),
      company: body.company.trim(),
      kind: body.kind,
      audience: body.audience?.length ? body.audience : ['projects'],
      benefits: body.benefits.trim(),
      eligibility: body.eligibility.trim(),
      howToApply: body.howToApply.trim(),
      applyUrl: body.applyUrl.trim(),
      sourceUrl: (body.sourceUrl || body.applyUrl).trim(),
      deadline: body.deadline || null,
      status: body.status || 'open',
      lastCheckedAt: new Date(),
      checkedBy: user.githubLogin ?? user.name,
      notes: body.notes?.trim() || null,
      needsRecheck: false,
    })
    .onConflictDoUpdate({
      target: schema.programs.slug,
      set: {
        name: body.name.trim(),
        company: body.company.trim(),
        kind: body.kind,
        audience: body.audience?.length ? body.audience : ['projects'],
        benefits: body.benefits.trim(),
        eligibility: body.eligibility.trim(),
        howToApply: body.howToApply.trim(),
        applyUrl: body.applyUrl.trim(),
        sourceUrl: (body.sourceUrl || body.applyUrl).trim(),
        deadline: body.deadline || null,
        status: body.status || 'open',
        lastCheckedAt: new Date(),
        checkedBy: user.githubLogin ?? user.name,
        notes: body.notes?.trim() || null,
        needsRecheck: false,
      },
    });

  // Only after the program is saved, so a failed save leaves the suggestion in the queue.
  if (Number.isInteger(body.suggestionId)) {
    await db
      .update(schema.programSuggestions)
      .set({ status: 'accepted' })
      .where(eq(schema.programSuggestions.id, Number(body.suggestionId)));
  }

  return c.json({ ok: true });
});

export async function handleApiRequest(request: Request, env: Env): Promise<Response> {
  const user = await getSessionUser(request, env);
  return apiApp.fetch(request, { __os_env: env, __os_user: user } as unknown as Record<string, unknown>);
}
