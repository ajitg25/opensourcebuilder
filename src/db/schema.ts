import {
  pgTable,
  text,
  integer,
  bigint,
  boolean,
  timestamp,
  serial,
  doublePrecision,
  date,
  jsonb,
  primaryKey,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

// Better Auth core + extended GitHub profile fields
export const user = pgTable(
  'user',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    emailVerified: boolean('email_verified').notNull().default(false),
    image: text('image'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    githubId: bigint('github_id', { mode: 'number' }).unique(),
    githubLogin: text('github_login'),
    xHandle: text('x_handle'),
    avatarUrl: text('avatar_url'),
    ghCreatedAt: timestamp('gh_created_at', { withTimezone: true }),
    publicRepos: integer('public_repos').notNull().default(0),
    followers: integer('followers').notNull().default(0),
    trusted: boolean('trusted').notNull().default(false),
    trustCheckedAt: timestamp('trust_checked_at', { withTimezone: true }),
    role: text('role').$type<'user' | 'admin'>().notNull().default('user'),
    bannedAt: timestamp('banned_at', { withTimezone: true }),
  },
  (t) => [index('user_github_login_idx').on(t.githubLogin)]
);

export const session = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  token: text('token').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
});

export const account = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export type ListingStatus = 'pending' | 'live' | 'hidden' | 'removed';
export type HelpType = 'code' | 'design' | 'testing' | 'docs' | 'feedback' | 'ai-credits' | 'infra';

export const listings = pgTable(
  'listings',
  {
    id: serial('id').primaryKey(),
    ownerUserId: text('owner_user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    ghRepoId: bigint('gh_repo_id', { mode: 'number' }).notNull().unique(),
    fullName: text('full_name').notNull(),
    isPrivate: boolean('is_private').notNull().default(false),
    pitch: text('pitch').notNull(),
    stuckOn: text('stuck_on').notNull(),
    stuckOnUpdatedAt: timestamp('stuck_on_updated_at', { withTimezone: true }).notNull().defaultNow(),
    helpTypes: text('help_types')
      .array()
      .$type<HelpType[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    status: text('status').$type<ListingStatus>().notNull().default('pending'),
    score: doublePrecision('score').notNull().default(0),
    voteCount: integer('vote_count').notNull().default(0),
    trustedVoteCount: integer('trusted_vote_count').notNull().default(0),
    flaggedVoteSpike: boolean('flagged_vote_spike').notNull().default(false),
    inactiveFlag: boolean('inactive_flag').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    removedAt: timestamp('removed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('listings_full_name_idx').on(t.fullName),
    index('listings_status_score_idx').on(t.status, t.score),
    index('listings_status_created_idx').on(t.status, t.createdAt),
  ]
);

export const listingTags = pgTable(
  'listing_tags',
  {
    listingId: integer('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    tag: text('tag').notNull(),
  },
  (t) => [primaryKey({ columns: [t.listingId, t.tag] })]
);

export const pinnedIssues = pgTable(
  'pinned_issues',
  {
    listingId: integer('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    ghIssueNumber: integer('gh_issue_number').notNull(),
    position: integer('position').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.listingId, t.ghIssueNumber] })]
);

export const votes = pgTable(
  'votes',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    listingId: integer('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    weight: integer('weight').notNull().default(1),
    comment: text('comment'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.listingId] }),
    index('votes_listing_created_idx').on(t.listingId, t.createdAt),
  ]
);

export const repoSnapshots = pgTable('repo_snapshots', {
  listingId: integer('listing_id')
    .primaryKey()
    .references(() => listings.id, { onDelete: 'cascade' }),
  stars: integer('stars').notNull().default(0),
  forks: integer('forks').notNull().default(0),
  language: text('language'),
  licenseName: text('license_name'),
  openIssuesCount: integer('open_issues_count').notNull().default(0),
  openPrsCount: integer('open_prs_count').notNull().default(0),
  lastCommitAt: timestamp('last_commit_at', { withTimezone: true }),
  archived: boolean('archived').notNull().default(false),
  etag: text('etag'),
  issuesEtag: text('issues_etag'),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
  fetchError: text('fetch_error'),
});

export const repoItems = pgTable(
  'repo_items',
  {
    id: serial('id').primaryKey(),
    listingId: integer('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<'issue' | 'pr'>().notNull(),
    number: integer('number').notNull(),
    title: text('title').notNull(),
    url: text('url').notNull(),
    authorLogin: text('author_login').notNull(),
    labels: text('labels')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    comments: integer('comments').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    draft: boolean('draft').notNull().default(false),
    needsReview: boolean('needs_review').notNull().default(false),
  },
  (t) => [uniqueIndex('repo_items_unique_idx').on(t.listingId, t.kind, t.number)]
);

export type ProgramKind = 'sponsorship' | 'grant' | 'credits' | 'license' | 'ambassador' | 'creator';
export type ProgramStatus = 'open' | 'closing' | 'closed' | 'paused';
export type ProgramAudience = 'individuals' | 'projects' | 'companies' | 'students';

export const programs = pgTable(
  'programs',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    company: text('company').notNull(),
    kind: text('kind').$type<ProgramKind>().notNull(),
    audience: text('audience')
      .array()
      .$type<ProgramAudience[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    benefits: text('benefits').notNull(),
    eligibility: text('eligibility').notNull(),
    howToApply: text('how_to_apply').notNull(),
    applyUrl: text('apply_url').notNull(),
    sourceUrl: text('source_url').notNull(),
    deadline: date('deadline'),
    status: text('status').$type<ProgramStatus>().notNull().default('open'),
    lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }).notNull().defaultNow(),
    checkedBy: text('checked_by').notNull().default('AjitGupta'),
    notes: text('notes'),
    needsRecheck: boolean('needs_recheck').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('programs_kind_status_deadline_idx').on(t.kind, t.status, t.deadline)]
);

export const programSuggestions = pgTable('program_suggestions', {
  id: serial('id').primaryKey(),
  userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  url: text('url').notNull(),
  note: text('note').notNull(),
  status: text('status').$type<'new' | 'accepted' | 'rejected'>().notNull().default('new'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const reports = pgTable('reports', {
  id: serial('id').primaryKey(),
  reporterUserId: text('reporter_user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  targetType: text('target_type').$type<'listing' | 'program' | 'user'>().notNull(),
  targetId: text('target_id').notNull(),
  reason: text('reason').notNull(),
  status: text('status').$type<'open' | 'actioned' | 'dismissed'>().notNull().default('open'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auditLog = pgTable('audit_log', {
  id: serial('id').primaryKey(),
  adminUserId: text('admin_user_id').references(() => user.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull(),
  detail: jsonb('detail').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// One row per anonymous visitor per day; `visitor` is a daily-salted hash, never an IP.
export const pageVisits = pgTable(
  'page_visits',
  {
    day: date('day').notNull(),
    visitor: text('visitor').notNull(),
    views: integer('views').notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.day, t.visitor] })]
);
