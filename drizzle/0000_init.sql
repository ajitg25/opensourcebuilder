-- Initial schema for open-source.pages.dev (Neon Postgres + Better Auth + App tables)

CREATE TABLE IF NOT EXISTS "user" (
  "id" text PRIMARY KEY,
  "name" text NOT NULL,
  "email" text NOT NULL UNIQUE,
  "email_verified" boolean NOT NULL DEFAULT false,
  "image" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "github_id" bigint UNIQUE,
  "github_login" text,
  "avatar_url" text,
  "gh_created_at" timestamptz,
  "public_repos" integer NOT NULL DEFAULT 0,
  "followers" integer NOT NULL DEFAULT 0,
  "trusted" boolean NOT NULL DEFAULT false,
  "trust_checked_at" timestamptz,
  "role" text NOT NULL DEFAULT 'user',
  "banned_at" timestamptz
);
CREATE INDEX IF NOT EXISTS "user_github_login_idx" ON "user" ("github_login");

CREATE TABLE IF NOT EXISTS "session" (
  "id" text PRIMARY KEY,
  "expires_at" timestamptz NOT NULL,
  "token" text NOT NULL UNIQUE,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "ip_address" text,
  "user_agent" text,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "account" (
  "id" text PRIMARY KEY,
  "account_id" text NOT NULL,
  "provider_id" text NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "access_token" text,
  "refresh_token" text,
  "id_token" text,
  "access_token_expires_at" timestamptz,
  "refresh_token_expires_at" timestamptz,
  "scope" text,
  "password" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "verification" (
  "id" text PRIMARY KEY,
  "identifier" text NOT NULL,
  "value" text NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "created_at" timestamptz DEFAULT now(),
  "updated_at" timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "listings" (
  "id" serial PRIMARY KEY,
  "owner_user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "gh_repo_id" bigint NOT NULL UNIQUE,
  "full_name" text NOT NULL,
  "pitch" text NOT NULL,
  "stuck_on" text NOT NULL,
  "stuck_on_updated_at" timestamptz NOT NULL DEFAULT now(),
  "help_types" text[] NOT NULL DEFAULT '{}'::text[],
  "status" text NOT NULL DEFAULT 'pending',
  "score" double precision NOT NULL DEFAULT 0,
  "vote_count" integer NOT NULL DEFAULT 0,
  "trusted_vote_count" integer NOT NULL DEFAULT 0,
  "flagged_vote_spike" boolean NOT NULL DEFAULT false,
  "inactive_flag" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "approved_at" timestamptz,
  "removed_at" timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS "listings_full_name_idx" ON "listings" ("full_name");
CREATE INDEX IF NOT EXISTS "listings_status_score_idx" ON "listings" ("status", "score" DESC);
CREATE INDEX IF NOT EXISTS "listings_status_created_idx" ON "listings" ("status", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "listings_search_gin_idx" ON "listings" USING GIN (
  to_tsvector('english', coalesce("full_name", '') || ' ' || coalesce("pitch", '') || ' ' || coalesce("stuck_on", ''))
);

CREATE TABLE IF NOT EXISTS "listing_tags" (
  "listing_id" integer NOT NULL REFERENCES "listings"("id") ON DELETE CASCADE,
  "tag" text NOT NULL,
  PRIMARY KEY ("listing_id", "tag")
);

CREATE TABLE IF NOT EXISTS "pinned_issues" (
  "listing_id" integer NOT NULL REFERENCES "listings"("id") ON DELETE CASCADE,
  "gh_issue_number" integer NOT NULL,
  "position" integer NOT NULL DEFAULT 0,
  PRIMARY KEY ("listing_id", "gh_issue_number")
);

CREATE TABLE IF NOT EXISTS "votes" (
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "listing_id" integer NOT NULL REFERENCES "listings"("id") ON DELETE CASCADE,
  "weight" integer NOT NULL DEFAULT 1,
  "comment" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id", "listing_id")
);
CREATE INDEX IF NOT EXISTS "votes_listing_created_idx" ON "votes" ("listing_id", "created_at");

CREATE TABLE IF NOT EXISTS "repo_snapshots" (
  "listing_id" integer PRIMARY KEY REFERENCES "listings"("id") ON DELETE CASCADE,
  "stars" integer NOT NULL DEFAULT 0,
  "forks" integer NOT NULL DEFAULT 0,
  "language" text,
  "license_name" text,
  "open_issues_count" integer NOT NULL DEFAULT 0,
  "open_prs_count" integer NOT NULL DEFAULT 0,
  "last_commit_at" timestamptz,
  "archived" boolean NOT NULL DEFAULT false,
  "etag" text,
  "issues_etag" text,
  "fetched_at" timestamptz NOT NULL DEFAULT now(),
  "fetch_error" text
);

CREATE TABLE IF NOT EXISTS "repo_items" (
  "id" serial PRIMARY KEY,
  "listing_id" integer NOT NULL REFERENCES "listings"("id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  "number" integer NOT NULL,
  "title" text NOT NULL,
  "url" text NOT NULL,
  "author_login" text NOT NULL,
  "labels" text[] NOT NULL DEFAULT '{}'::text[],
  "comments" integer NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL,
  "draft" boolean NOT NULL DEFAULT false,
  "needs_review" boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX IF NOT EXISTS "repo_items_unique_idx" ON "repo_items" ("listing_id", "kind", "number");

CREATE TABLE IF NOT EXISTS "programs" (
  "id" serial PRIMARY KEY,
  "slug" text NOT NULL UNIQUE,
  "name" text NOT NULL,
  "company" text NOT NULL,
  "kind" text NOT NULL,
  "audience" text[] NOT NULL DEFAULT '{}'::text[],
  "benefits" text NOT NULL,
  "eligibility" text NOT NULL,
  "how_to_apply" text NOT NULL,
  "apply_url" text NOT NULL,
  "source_url" text NOT NULL,
  "deadline" date,
  "status" text NOT NULL DEFAULT 'open',
  "last_checked_at" timestamptz NOT NULL DEFAULT now(),
  "checked_by" text NOT NULL DEFAULT 'AjitGupta',
  "notes" text,
  "needs_recheck" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "programs_kind_status_deadline_idx" ON "programs" ("kind", "status", "deadline");
CREATE INDEX IF NOT EXISTS "programs_search_gin_idx" ON "programs" USING GIN (
  to_tsvector('english', coalesce("name", '') || ' ' || coalesce("company", '') || ' ' || coalesce("benefits", ''))
);

CREATE TABLE IF NOT EXISTS "program_suggestions" (
  "id" serial PRIMARY KEY,
  "user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  "name" text NOT NULL,
  "url" text NOT NULL,
  "note" text NOT NULL,
  "status" text NOT NULL DEFAULT 'new',
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "reports" (
  "id" serial PRIMARY KEY,
  "reporter_user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "target_type" text NOT NULL,
  "target_id" text NOT NULL,
  "reason" text NOT NULL,
  "status" text NOT NULL DEFAULT 'open',
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "audit_log" (
  "id" serial PRIMARY KEY,
  "admin_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  "action" text NOT NULL,
  "target_type" text NOT NULL,
  "target_id" text NOT NULL,
  "detail" jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
