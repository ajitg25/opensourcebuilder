import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import {
  DEMO_LISTINGS,
  SEED_PROGRAMS,
  type DemoListing,
  type SeedProgram,
} from '@/db/seed-data';
import type { Env } from '@/env';
import type { HelpType, ProgramAudience, ProgramKind, ProgramStatus } from '@/db/schema';

export interface RepoCardItem {
  id: number;
  fullName: string;
  isPrivate: boolean;
  ownerUserId: string;
  ownerLogin: string;
  ownerXHandle: string | null;
  ownerAvatarUrl: string;
  pitch: string;
  stuckOn: string;
  stuckOnUpdatedAt: string;
  helpTypes: HelpType[];
  tags: string[];
  score: number;
  voteCount: number;
  trustedVoteCount: number;
  stars: number;
  forks: number;
  language: string | null;
  licenseName: string | null;
  openIssuesCount: number;
  openPrsCount: number;
  lastCommitAt: string | null;
  fetchedAt: string;
  createdAt: string;
  inactiveFlag: boolean;
  hasVoted: boolean;
  isOwner: boolean;
  hasHelpWantedAndNoRecentPr: boolean;
  pinnedIssueNumbers: number[];
  voteComments?: Array<{
    authorLogin: string;
    comment: string;
    createdAt: string;
  }>;
  items: DemoListing['items'];
}

export interface ProgramItem {
  id: number;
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
  deadline: string | null;
  status: ProgramStatus;
  lastCheckedAt: string;
  checkedBy: string;
  notes: string | null;
  needsRecheck: boolean;
}

const SPONSOR_KINDS: ProgramKind[] = ['sponsorship', 'grant', 'credits', 'license'];
const AMBASSADOR_KINDS: ProgramKind[] = ['ambassador', 'creator'];

function mapSeedProgram(p: SeedProgram, index: number): ProgramItem {
  return {
    id: index + 1,
    slug: p.slug,
    name: p.name,
    company: p.company,
    kind: p.kind,
    audience: p.audience,
    benefits: p.benefits,
    eligibility: p.eligibility,
    howToApply: p.howToApply,
    applyUrl: p.applyUrl,
    sourceUrl: p.sourceUrl,
    deadline: p.deadline,
    status: p.status,
    lastCheckedAt: p.lastCheckedAt,
    checkedBy: p.checkedBy,
    notes: p.notes ?? null,
    needsRecheck: false,
  };
}

function mapDemoListing(d: DemoListing, viewerLogin?: string | null): RepoCardItem {
  const fourteenDaysAgo = Date.now() - 14 * 86_400_000;
  const hasHelpWanted = d.items.some(
    (it) =>
      it.kind === 'issue' &&
      it.labels.some((l) => l.toLowerCase() === 'help wanted' || l.toLowerCase() === 'good first issue')
  );
  const hasRecentPr = d.items.some(
    (it) => it.kind === 'pr' && new Date(it.createdAt).getTime() >= fourteenDaysAgo
  );

  return {
    id: d.id,
    fullName: d.fullName,
    isPrivate: Boolean(d.isPrivate),
    ownerUserId: `demo-${d.ownerLogin}`,
    ownerLogin: d.ownerLogin,
    ownerXHandle: d.ownerXHandle ?? null,
    ownerAvatarUrl: d.ownerAvatarUrl,
    pitch: d.pitch,
    stuckOn: d.stuckOn,
    stuckOnUpdatedAt: d.stuckOnUpdatedAt,
    helpTypes: d.helpTypes,
    tags: d.tags,
    score: d.score,
    voteCount: d.voteCount,
    trustedVoteCount: d.trustedVoteCount,
    stars: d.stars,
    forks: d.forks,
    language: d.language,
    licenseName: d.licenseName,
    openIssuesCount: d.openIssuesCount,
    openPrsCount: d.openPrsCount,
    lastCommitAt: d.lastCommitAt,
    fetchedAt: d.fetchedAt,
    createdAt: d.createdAt,
    inactiveFlag: false,
    hasVoted: false,
    isOwner: Boolean(viewerLogin && viewerLogin.toLowerCase() === d.ownerLogin.toLowerCase()),
    hasHelpWantedAndNoRecentPr: hasHelpWanted && !hasRecentPr,
    pinnedIssueNumbers: [],
    items: d.items,
  };
}

export type BoardTab = 'trending' | 'new' | 'top' | 'needs-help';

export async function getBoardListings(
  env: Env | undefined,
  opts: {
    tab?: BoardTab;
    language?: string;
    helpType?: string;
    q?: string;
    viewerUserId?: string | null;
    viewerLogin?: string | null;
  }
): Promise<{ listings: RepoCardItem[]; languages: string[]; isDemoMode: boolean }> {
  const tab = opts.tab ?? 'trending';
  const language = opts.language?.trim() || '';
  const helpType = opts.helpType?.trim() || '';
  const q = opts.q?.trim().toLowerCase() || '';

  if (!env?.DATABASE_URL) {
    let items = DEMO_LISTINGS.map((d) => mapDemoListing(d, opts.viewerLogin));
    const languages = Array.from(
      new Set(items.map((i) => i.language).filter((x): x is string => Boolean(x)))
    ).sort();

    if (language) {
      items = items.filter((i) => i.language?.toLowerCase() === language.toLowerCase());
    }
    if (helpType) {
      items = items.filter((i) => i.helpTypes.includes(helpType as HelpType));
    }
    if (q) {
      items = items.filter((i) =>
        `${i.fullName} ${i.pitch} ${i.stuckOn} ${i.tags.join(' ')}`.toLowerCase().includes(q)
      );
    }
    if (tab === 'needs-help') {
      items = items.filter((i) => i.hasHelpWantedAndNoRecentPr);
    }
    if (tab === 'new') {
      items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } else if (tab === 'top') {
      items.sort((a, b) => b.trustedVoteCount - a.trustedVoteCount);
    } else {
      items.sort((a, b) => b.score - a.score);
    }

    return { listings: items, languages, isDemoMode: true };
  }

  const db = getDb(env.DATABASE_URL);
  const rows = await db
    .select({
      listing: schema.listings,
      owner: schema.user,
      snapshot: schema.repoSnapshots,
    })
    .from(schema.listings)
    .innerJoin(schema.user, eq(schema.listings.ownerUserId, schema.user.id))
    .leftJoin(schema.repoSnapshots, eq(schema.listings.id, schema.repoSnapshots.listingId))
    .where(eq(schema.listings.status, 'live'))
    .orderBy(
      tab === 'new'
        ? desc(schema.listings.createdAt)
        : tab === 'top'
          ? desc(schema.listings.trustedVoteCount)
          : desc(schema.listings.score)
    )
    .limit(100);

  if (rows.length === 0) {
    return { listings: [], languages: [], isDemoMode: false };
  }

  const listingIds = rows.map((r) => r.listing.id);
  const [tagRows, itemRows, pinnedRows, voteRows] = await Promise.all([
    db.select().from(schema.listingTags).where(inArray(schema.listingTags.listingId, listingIds)),
    db.select().from(schema.repoItems).where(inArray(schema.repoItems.listingId, listingIds)),
    db.select().from(schema.pinnedIssues).where(inArray(schema.pinnedIssues.listingId, listingIds)),
    opts.viewerUserId
      ? db
          .select()
          .from(schema.votes)
          .where(
            and(
              eq(schema.votes.userId, opts.viewerUserId),
              inArray(schema.votes.listingId, listingIds)
            )
          )
      : Promise.resolve([]),
  ]);

  const tagsByListing = new Map<number, string[]>();
  for (const t of tagRows) {
    const arr = tagsByListing.get(t.listingId) ?? [];
    arr.push(t.tag);
    tagsByListing.set(t.listingId, arr);
  }

  const itemsByListing = new Map<number, DemoListing['items']>();
  for (const it of itemRows) {
    const arr = itemsByListing.get(it.listingId) ?? [];
    arr.push({
      kind: it.kind,
      number: it.number,
      title: it.title,
      url: it.url,
      authorLogin: it.authorLogin,
      labels: it.labels,
      comments: it.comments,
      createdAt: it.createdAt.toISOString(),
      updatedAt: it.updatedAt.toISOString(),
      draft: it.draft,
      needsReview: it.needsReview,
    });
    itemsByListing.set(it.listingId, arr);
  }

  const pinnedByListing = new Map<number, number[]>();
  for (const p of pinnedRows) {
    const arr = pinnedByListing.get(p.listingId) ?? [];
    arr.push(p.ghIssueNumber);
    pinnedByListing.set(p.listingId, arr);
  }

  const votedIds = new Set(voteRows.map((v) => v.listingId));
  const fourteenDaysAgo = Date.now() - 14 * 86_400_000;

  let mapped: RepoCardItem[] = rows.map(({ listing, owner, snapshot }) => {
    const repoItems = itemsByListing.get(listing.id) ?? [];
    const hasHelpWanted = repoItems.some(
      (it) =>
        it.kind === 'issue' &&
        it.labels.some((l) => l.toLowerCase() === 'help wanted' || l.toLowerCase() === 'good first issue')
    );
    const hasRecentPr = repoItems.some(
      (it) => it.kind === 'pr' && new Date(it.createdAt).getTime() >= fourteenDaysAgo
    );

    return {
      id: listing.id,
      fullName: listing.fullName,
      isPrivate: listing.isPrivate,
      ownerUserId: listing.ownerUserId,
      ownerLogin: owner.githubLogin ?? owner.name,
      ownerXHandle: owner.xHandle ?? null,
      ownerAvatarUrl: owner.avatarUrl ?? owner.image ?? 'https://avatars.githubusercontent.com/u/9919?v=4',
      pitch: listing.pitch,
      stuckOn: listing.stuckOn,
      stuckOnUpdatedAt: listing.stuckOnUpdatedAt.toISOString(),
      helpTypes: listing.helpTypes,
      tags: tagsByListing.get(listing.id) ?? [],
      score: listing.score,
      voteCount: listing.voteCount,
      trustedVoteCount: listing.trustedVoteCount,
      stars: snapshot?.stars ?? 0,
      forks: snapshot?.forks ?? 0,
      language: snapshot?.language ?? null,
      licenseName: snapshot?.licenseName ?? null,
      openIssuesCount: snapshot?.openIssuesCount ?? 0,
      openPrsCount: snapshot?.openPrsCount ?? 0,
      lastCommitAt: snapshot?.lastCommitAt?.toISOString() ?? null,
      fetchedAt: snapshot?.fetchedAt.toISOString() ?? listing.createdAt.toISOString(),
      createdAt: listing.createdAt.toISOString(),
      inactiveFlag: listing.inactiveFlag,
      hasVoted: votedIds.has(listing.id),
      isOwner: Boolean(opts.viewerUserId && opts.viewerUserId === listing.ownerUserId),
      hasHelpWantedAndNoRecentPr: hasHelpWanted && !hasRecentPr,
      pinnedIssueNumbers: pinnedByListing.get(listing.id) ?? [],
      items: repoItems,
    };
  });

  const languages = Array.from(
    new Set(mapped.map((i) => i.language).filter((x): x is string => Boolean(x)))
  ).sort();

  if (language) {
    mapped = mapped.filter((i) => i.language?.toLowerCase() === language.toLowerCase());
  }
  if (helpType) {
    mapped = mapped.filter((i) => i.helpTypes.includes(helpType as HelpType));
  }
  if (q) {
    mapped = mapped.filter((i) =>
      `${i.fullName} ${i.pitch} ${i.stuckOn} ${i.tags.join(' ')}`.toLowerCase().includes(q)
    );
  }
  if (tab === 'needs-help') {
    mapped = mapped.filter((i) => i.hasHelpWantedAndNoRecentPr);
  }

  return { listings: mapped, languages, isDemoMode: false };
}

export async function getListingByFullName(
  env: Env | undefined,
  owner: string,
  repo: string,
  viewerUserId?: string | null,
  viewerLogin?: string | null
): Promise<{ listing: RepoCardItem | null; otherListings: RepoCardItem[]; isDemoMode: boolean }> {
  const fullName = `${owner}/${repo}`.toLowerCase();

  if (!env?.DATABASE_URL) {
    const found = DEMO_LISTINGS.find((d) => d.fullName.toLowerCase() === fullName);
    if (!found) return { listing: null, otherListings: [], isDemoMode: true };
    const others = DEMO_LISTINGS.filter(
      (d) => d.ownerLogin.toLowerCase() === found.ownerLogin.toLowerCase() && d.id !== found.id
    ).map((d) => mapDemoListing(d, viewerLogin));
    return {
      listing: mapDemoListing(found, viewerLogin),
      otherListings: others,
      isDemoMode: true,
    };
  }

  const db = getDb(env.DATABASE_URL);
  const rows = await db
    .select({
      listing: schema.listings,
      owner: schema.user,
      snapshot: schema.repoSnapshots,
    })
    .from(schema.listings)
    .innerJoin(schema.user, eq(schema.listings.ownerUserId, schema.user.id))
    .leftJoin(schema.repoSnapshots, eq(schema.listings.id, schema.repoSnapshots.listingId))
    .where(sql`lower(${schema.listings.fullName}) = ${fullName}`)
    .limit(1);

  if (rows.length === 0) return { listing: null, otherListings: [], isDemoMode: false };

  const { listing, owner: ownerUser, snapshot } = rows[0];
  if (listing.status === 'removed' || (listing.status !== 'live' && listing.ownerUserId !== viewerUserId)) {
    return { listing: null, otherListings: [], isDemoMode: false };
  }

  const [tags, items, pinned, vote, voteCommentRows, others] = await Promise.all([
    db.select().from(schema.listingTags).where(eq(schema.listingTags.listingId, listing.id)),
    db.select().from(schema.repoItems).where(eq(schema.repoItems.listingId, listing.id)),
    db.select().from(schema.pinnedIssues).where(eq(schema.pinnedIssues.listingId, listing.id)),
    viewerUserId
      ? db
          .select()
          .from(schema.votes)
          .where(and(eq(schema.votes.userId, viewerUserId), eq(schema.votes.listingId, listing.id)))
      : Promise.resolve([]),
    db
      .select({
        comment: schema.votes.comment,
        createdAt: schema.votes.createdAt,
        authorLogin: schema.user.githubLogin,
        authorName: schema.user.name,
      })
      .from(schema.votes)
      .innerJoin(schema.user, eq(schema.votes.userId, schema.user.id))
      .where(and(eq(schema.votes.listingId, listing.id), sql`${schema.votes.comment} is not null`))
      .orderBy(desc(schema.votes.createdAt))
      .limit(30),
    db
      .select({
        listing: schema.listings,
        snapshot: schema.repoSnapshots,
      })
      .from(schema.listings)
      .leftJoin(schema.repoSnapshots, eq(schema.listings.id, schema.repoSnapshots.listingId))
      .where(
        and(
          eq(schema.listings.ownerUserId, listing.ownerUserId),
          eq(schema.listings.status, 'live')
        )
      )
      .limit(5),
  ]);

  const card: RepoCardItem = {
    id: listing.id,
    fullName: listing.fullName,
    isPrivate: listing.isPrivate,
    ownerUserId: listing.ownerUserId,
    ownerLogin: ownerUser.githubLogin ?? ownerUser.name,
    ownerXHandle: ownerUser.xHandle ?? null,
    ownerAvatarUrl: ownerUser.avatarUrl ?? ownerUser.image ?? 'https://avatars.githubusercontent.com/u/9919?v=4',
    pitch: listing.pitch,
    stuckOn: listing.stuckOn,
    stuckOnUpdatedAt: listing.stuckOnUpdatedAt.toISOString(),
    helpTypes: listing.helpTypes,
    tags: tags.map((t) => t.tag),
    score: listing.score,
    voteCount: listing.voteCount,
    trustedVoteCount: listing.trustedVoteCount,
    stars: snapshot?.stars ?? 0,
    forks: snapshot?.forks ?? 0,
    language: snapshot?.language ?? null,
    licenseName: snapshot?.licenseName ?? null,
    openIssuesCount: snapshot?.openIssuesCount ?? 0,
    openPrsCount: snapshot?.openPrsCount ?? 0,
    lastCommitAt: snapshot?.lastCommitAt?.toISOString() ?? null,
    fetchedAt: snapshot?.fetchedAt.toISOString() ?? listing.createdAt.toISOString(),
    createdAt: listing.createdAt.toISOString(),
    inactiveFlag: listing.inactiveFlag,
    hasVoted: vote.length > 0,
    isOwner: Boolean(viewerUserId && viewerUserId === listing.ownerUserId),
    hasHelpWantedAndNoRecentPr: false,
    pinnedIssueNumbers: pinned.sort((a, b) => a.position - b.position).map((p) => p.ghIssueNumber),
    voteComments: voteCommentRows
      .filter((r) => Boolean(r.comment))
      .map((r) => ({
        authorLogin: r.authorLogin ?? r.authorName,
        comment: r.comment as string,
        createdAt: r.createdAt.toISOString(),
      })),
    items: items.map((it) => ({
      kind: it.kind,
      number: it.number,
      title: it.title,
      url: it.url,
      authorLogin: it.authorLogin,
      labels: it.labels,
      comments: it.comments,
      createdAt: it.createdAt.toISOString(),
      updatedAt: it.updatedAt.toISOString(),
      draft: it.draft,
      needsReview: it.needsReview,
    })),
  };

  const otherListings: RepoCardItem[] = others
    .filter((o) => o.listing.id !== listing.id)
    .map((o) => ({
      ...card,
      id: o.listing.id,
      fullName: o.listing.fullName,
      pitch: o.listing.pitch,
      stuckOn: o.listing.stuckOn,
      voteCount: o.listing.voteCount,
      stars: o.snapshot?.stars ?? 0,
      language: o.snapshot?.language ?? null,
      items: [],
    }));

  return { listing: card, otherListings, isDemoMode: false };
}

export async function getProgramsList(
  env: Env | undefined,
  opts: {
    group?: 'sponsors' | 'ambassadors' | 'all';
    kind?: string;
    audience?: string;
    status?: string;
    sort?: 'deadline' | 'checked';
    q?: string;
  }
): Promise<{ programs: ProgramItem[]; isDemoMode: boolean }> {
  const group = opts.group ?? 'all';
  const kindFilter = opts.kind?.trim() || '';
  const audienceFilter = opts.audience?.trim() || '';
  const statusFilter = opts.status?.trim() || '';
  const q = opts.q?.trim().toLowerCase() || '';

  let list: ProgramItem[];
  let isDemoMode = false;

  if (!env?.DATABASE_URL) {
    list = SEED_PROGRAMS.map(mapSeedProgram);
    isDemoMode = true;
  } else {
    const db = getDb(env.DATABASE_URL);
    const rows = await db.select().from(schema.programs);
    if (rows.length === 0) {
      list = SEED_PROGRAMS.map(mapSeedProgram);
    } else {
      list = rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        name: r.name,
        company: r.company,
        kind: r.kind,
        audience: r.audience,
        benefits: r.benefits,
        eligibility: r.eligibility,
        howToApply: r.howToApply,
        applyUrl: r.applyUrl,
        sourceUrl: r.sourceUrl,
        deadline: r.deadline,
        status: r.status,
        lastCheckedAt: r.lastCheckedAt.toISOString(),
        checkedBy: r.checkedBy,
        notes: r.notes,
        needsRecheck: r.needsRecheck,
      }));
    }
  }

  if (group === 'sponsors') {
    list = list.filter((p) => SPONSOR_KINDS.includes(p.kind));
  } else if (group === 'ambassadors') {
    list = list.filter((p) => AMBASSADOR_KINDS.includes(p.kind));
  }

  if (kindFilter) {
    list = list.filter((p) => p.kind === kindFilter);
  }
  if (audienceFilter) {
    list = list.filter((p) => p.audience.includes(audienceFilter as ProgramAudience));
  }
  if (statusFilter) {
    list = list.filter((p) => p.status === statusFilter);
  }
  if (q) {
    list = list.filter((p) =>
      `${p.name} ${p.company} ${p.benefits} ${p.eligibility}`.toLowerCase().includes(q)
    );
  }

  if (opts.sort === 'checked') {
    list.sort((a, b) => new Date(b.lastCheckedAt).getTime() - new Date(a.lastCheckedAt).getTime());
  } else {
    list.sort((a, b) => {
      if (a.status === 'closed' && b.status !== 'closed') return 1;
      if (b.status === 'closed' && a.status !== 'closed') return -1;
      if (a.deadline && b.deadline) return a.deadline.localeCompare(b.deadline);
      if (a.deadline && !b.deadline) return -1;
      if (!a.deadline && b.deadline) return 1;
      return a.name.localeCompare(b.name);
    });
  }

  return { programs: list, isDemoMode };
}

export async function getProgramBySlug(
  env: Env | undefined,
  slug: string
): Promise<{ program: ProgramItem | null; isDemoMode: boolean }> {
  if (!env?.DATABASE_URL) {
    const idx = SEED_PROGRAMS.findIndex((p) => p.slug === slug);
    return {
      program: idx >= 0 ? mapSeedProgram(SEED_PROGRAMS[idx], idx) : null,
      isDemoMode: true,
    };
  }

  const db = getDb(env.DATABASE_URL);
  const rows = await db.select().from(schema.programs).where(eq(schema.programs.slug, slug)).limit(1);
  if (rows.length === 0) {
    const idx = SEED_PROGRAMS.findIndex((p) => p.slug === slug);
    return {
      program: idx >= 0 ? mapSeedProgram(SEED_PROGRAMS[idx], idx) : null,
      isDemoMode: false,
    };
  }

  const r = rows[0];
  return {
    program: {
      id: r.id,
      slug: r.slug,
      name: r.name,
      company: r.company,
      kind: r.kind,
      audience: r.audience,
      benefits: r.benefits,
      eligibility: r.eligibility,
      howToApply: r.howToApply,
      applyUrl: r.applyUrl,
      sourceUrl: r.sourceUrl,
      deadline: r.deadline,
      status: r.status,
      lastCheckedAt: r.lastCheckedAt.toISOString(),
      checkedBy: r.checkedBy,
      notes: r.notes,
      needsRecheck: r.needsRecheck,
    },
    isDemoMode: false,
  };
}

export async function getClosingSoonPrograms(env: Env | undefined, limit = 5): Promise<ProgramItem[]> {
  const { programs } = await getProgramsList(env, { group: 'all', sort: 'deadline' });
  const openOnes = programs.filter((p) => p.status !== 'closed' && p.status !== 'paused');
  return openOnes.slice(0, limit);
}

export async function getUserProfile(env: Env | undefined, login: string) {
  if (!env?.DATABASE_URL) {
    const userListings = DEMO_LISTINGS.filter(
      (d) => d.ownerLogin.toLowerCase() === login.toLowerCase()
    ).map((d) => mapDemoListing(d));
    if (userListings.length === 0) return null;
    return {
      login: userListings[0].ownerLogin,
      xHandle: userListings[0].ownerXHandle,
      avatarUrl: userListings[0].ownerAvatarUrl,
      joinedAt: userListings[0].createdAt,
      votesGivenCount: 14,
      listings: userListings,
    };
  }

  const db = getDb(env.DATABASE_URL);
  const users = await db
    .select()
    .from(schema.user)
    .where(sql`lower(${schema.user.githubLogin}) = ${login.toLowerCase()}`)
    .limit(1);
  if (users.length === 0) return null;

  const u = users[0];
  const [rows, votesRows] = await Promise.all([
    db
      .select({ listing: schema.listings, snapshot: schema.repoSnapshots })
      .from(schema.listings)
      .leftJoin(schema.repoSnapshots, eq(schema.listings.id, schema.repoSnapshots.listingId))
      .where(and(eq(schema.listings.ownerUserId, u.id), eq(schema.listings.status, 'live')))
      .orderBy(desc(schema.listings.createdAt)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.votes)
      .where(eq(schema.votes.userId, u.id)),
  ]);

  return {
    login: u.githubLogin ?? u.name,
    xHandle: u.xHandle ?? null,
    avatarUrl: u.avatarUrl ?? u.image ?? 'https://avatars.githubusercontent.com/u/9919?v=4',
    joinedAt: u.createdAt.toISOString(),
    votesGivenCount: votesRows[0]?.count ?? 0,
    listings: rows.map(({ listing, snapshot }) => ({
      id: listing.id,
      fullName: listing.fullName,
      isPrivate: listing.isPrivate,
      ownerUserId: listing.ownerUserId,
      ownerLogin: u.githubLogin ?? u.name,
      ownerXHandle: u.xHandle ?? null,
      ownerAvatarUrl: u.avatarUrl ?? u.image ?? '',
      pitch: listing.pitch,
      stuckOn: listing.stuckOn,
      stuckOnUpdatedAt: listing.stuckOnUpdatedAt.toISOString(),
      helpTypes: listing.helpTypes,
      tags: [],
      score: listing.score,
      voteCount: listing.voteCount,
      trustedVoteCount: listing.trustedVoteCount,
      stars: snapshot?.stars ?? 0,
      forks: snapshot?.forks ?? 0,
      language: snapshot?.language ?? null,
      licenseName: snapshot?.licenseName ?? null,
      openIssuesCount: snapshot?.openIssuesCount ?? 0,
      openPrsCount: snapshot?.openPrsCount ?? 0,
      lastCommitAt: snapshot?.lastCommitAt?.toISOString() ?? null,
      fetchedAt: snapshot?.fetchedAt.toISOString() ?? listing.createdAt.toISOString(),
      createdAt: listing.createdAt.toISOString(),
      inactiveFlag: listing.inactiveFlag,
      hasVoted: false,
      isOwner: false,
      hasHelpWantedAndNoRecentPr: false,
      pinnedIssueNumbers: [],
      items: [],
    })),
  };
}

export async function getUserSettingsListings(env: Env | undefined, userId: string) {
  if (!env?.DATABASE_URL) return [];
  const db = getDb(env.DATABASE_URL);
  const rows = await db
    .select()
    .from(schema.listings)
    .where(and(eq(schema.listings.ownerUserId, userId), sql`${schema.listings.status} != 'removed'`))
    .orderBy(desc(schema.listings.createdAt));

  return rows.map((l) => ({
    id: l.id,
    fullName: l.fullName,
    pitch: l.pitch,
    stuckOn: l.stuckOn,
    stuckOnUpdatedAt: l.stuckOnUpdatedAt.toISOString(),
    helpTypes: l.helpTypes,
    status: l.status,
    voteCount: l.voteCount,
  }));
}

export async function getAdminDashboardData(env: Env | undefined) {
  if (!env?.DATABASE_URL) {
    return {
      isDemoMode: true,
      pendingListings: [],
      suggestions: [],
      reports: [],
      programs: SEED_PROGRAMS.map(mapSeedProgram),
      health: {
        totalListings: DEMO_LISTINGS.length,
        lastRefreshAt: new Date().toISOString(),
        failedRefreshes: 0,
      },
    };
  }

  const db = getDb(env.DATABASE_URL);
  const [pendingListings, suggestions, reports, programs, snapshots] = await Promise.all([
    db
      .select({ listing: schema.listings, owner: schema.user })
      .from(schema.listings)
      .innerJoin(schema.user, eq(schema.listings.ownerUserId, schema.user.id))
      .where(eq(schema.listings.status, 'pending'))
      .orderBy(desc(schema.listings.createdAt)),
    db
      .select()
      .from(schema.programSuggestions)
      .where(eq(schema.programSuggestions.status, 'new'))
      .orderBy(desc(schema.programSuggestions.createdAt)),
    db
      .select()
      .from(schema.reports)
      .where(eq(schema.reports.status, 'open'))
      .orderBy(desc(schema.reports.createdAt)),
    db.select().from(schema.programs).orderBy(desc(schema.programs.needsRecheck), schema.programs.name),
    db.select().from(schema.repoSnapshots).orderBy(desc(schema.repoSnapshots.fetchedAt)),
  ]);

  const failedRefreshes = snapshots.filter((s) => Boolean(s.fetchError)).length;
  const lastRefreshAt = snapshots[0]?.fetchedAt?.toISOString() ?? null;

  return {
    isDemoMode: false,
    pendingListings: pendingListings.map(({ listing, owner }) => ({
      id: listing.id,
      fullName: listing.fullName,
      pitch: listing.pitch,
      stuckOn: listing.stuckOn,
      ownerLogin: owner.githubLogin ?? owner.name,
      trusted: owner.trusted,
      createdAt: listing.createdAt.toISOString(),
    })),
    suggestions: suggestions.map((s) => ({
      id: s.id,
      name: s.name,
      url: s.url,
      note: s.note,
      createdAt: s.createdAt.toISOString(),
    })),
    reports: reports.map((r) => ({
      id: r.id,
      targetType: r.targetType,
      targetId: r.targetId,
      reason: r.reason,
      createdAt: r.createdAt.toISOString(),
    })),
    programs: programs.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      company: r.company,
      kind: r.kind,
      audience: r.audience,
      benefits: r.benefits,
      eligibility: r.eligibility,
      howToApply: r.howToApply,
      applyUrl: r.applyUrl,
      sourceUrl: r.sourceUrl,
      deadline: r.deadline,
      status: r.status,
      lastCheckedAt: r.lastCheckedAt.toISOString(),
      checkedBy: r.checkedBy,
      notes: r.notes,
      needsRecheck: r.needsRecheck,
    })),
    health: {
      totalListings: snapshots.length,
      lastRefreshAt,
      failedRefreshes,
    },
  };
}
