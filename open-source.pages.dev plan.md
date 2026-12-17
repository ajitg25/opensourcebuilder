# open-source.pages.dev plan

Dec 17, 2026 · @Ajit Gupta

Build open-source.pages.dev as an Astro site on Cloudflare Pages with GitHub-only sign-in through self-hosted Better Auth and a Neon Postgres database. Ship the sponsors and ambassadors pages first, then the voting repo board about two weeks later.

## Goal and users

open-source.pages.dev is a public board where builders post a GitHub repo, say what they are stuck on, and get help from people who vote and contribute. A second part lists open-source sponsorship and ambassador programs, kept current with deadlines and a last-checked date.

**One-line pitch:** Stuck on your side project? Post your repo, say where you need help, and let the community push it forward.

**Who it is for**

| User | What they want | What they do on the site |
| --- | --- | --- |
| Builder (build-in-public) | Help, eyes and contributors when short on time, mindshare or AI credits | Adds a repo, writes a “stuck on” note, tags issues as help wanted |
| Contributor | A real project to help, with a clear first task | Browses the board, upvotes, opens an issue or PR on GitHub |
| Maintainer looking for money or credits | Sponsorship, grants, free credits, ambassador perks | Reads the sponsors and ambassadors pages, filters by type and deadline |
| You (admin) | A clean board and an up-to-date programs list | Reviews new repos and reports, edits program listings |

**What success looks like after 3 months:** 150+ listed repos, 1,000+ GitHub sign-ins, 50+ programs listed with a last-checked date under 30 days, and the sponsors page ranking on Google for searches like “open source sponsorship programs”.

**What the site is not:** a code host, a chat app or a payments platform. All real work (issues, PRs, discussion) stays on GitHub; the site points people there.

## Pages and user flows

The site has 8 public pages and 1 admin page; anyone can browse, and only GitHub-signed-in users can submit, vote or report.

| Page | URL | Who | What it shows |
| --- | --- | --- | --- |
| Home / board | `/` | Everyone | Ranked repo cards, tabs: Trending, New, Top this month, Needs help |
| Repo page | `/r/{owner}/{repo}` | Everyone | Stuck-on note, open issues, open PRs, stars, last commit, vote button |
| Submit | `/submit` | Signed in | Form to add a repo |
| Sponsors | `/sponsors` | Everyone | Sponsorship, grant and credit programs with filters and deadlines |
| Ambassadors | `/ambassadors` | Everyone | Ambassador and creator programs with perks and deadlines |
| Program detail | `/programs/{slug}` | Everyone | One program: who it is for, what you get, how to apply, last checked |
| Profile | `/u/{github_login}` | Everyone | A builder’s listed repos and votes given |
| Settings | `/me` | Signed in | Edit or remove your listings, delete account |
| Admin | `/admin` | You only | Review queue, reports, program editor, refresh status |

### Submit a repo

1. User clicks **Add your repo**; if signed out, they sign in with GitHub and return to `/submit`.
2. They paste a GitHub URL or pick from a dropdown of their own public repos (loaded from GitHub with their token).
3. The server checks: repo is public, has an open-source licence, is not a fork, not archived, has at least 1 commit in the last 90 days, and the user is the owner or has push access (so nobody lists someone else’s repo).
4. They fill in: a one-line pitch (max 100 characters), **What I’m stuck on** (max 500 characters), help types (tick boxes: code, design, testing, docs, feedback, AI credits, infra), and up to 5 tags (language and topic).
5. Optional: pick issues labeled `help wanted` or `good first issue` to pin on the card.
6. The listing goes live at once if the account passes the trust check (see Ranking); otherwise it waits in the admin queue.

### Vote

1. Upvote arrow on every card and repo page; signed-out users get the GitHub sign-in prompt first.
2. One vote per account per repo; clicking again removes it.
3. You cannot vote for your own repo.
4. The count updates at once on screen; the ranking score updates within a few minutes.

### Repo page

1. Header: repo name, owner avatar, pitch, GitHub link, stars, language, last commit date, vote button.
2. **Stuck on** box at the top, with help-type chips and the date the builder last updated it.
3. Two tabs: **Open issues** (help-wanted and good-first-issue first) and **Open PRs** (newest first, with “needs review” when no review yet).
4. Every issue and PR row links straight to GitHub; the site never copies comments or code.
5. Footer: “Data from GitHub, refreshed {time}” and a Report link.

### Sponsors and ambassadors

1. Filters: type (cash, credits, licenses, grant, ambassador, creator), who it is for (individuals, projects, companies, students), status (open, closing soon, rolling, closed).
2. Each row: program name, company, what you get, deadline or “rolling”, last checked date, Apply link.
3. **Suggest a program** button (signed in) opens a short form that goes to the admin queue.
4. **Report outdated** link on each program pushes it to the top of your re-check list.

### Profile and settings

1. Profile shows the GitHub avatar, login, listed repos and how many votes they have given.
2. Settings lets builders edit the stuck-on note (which resets the “updated” date), hide a listing, or delete their account and votes.

### Admin

1. Queue tab: new listings from low-trust accounts and suggested programs, each with Approve or Reject.
2. Reports tab: reported repos and programs with the reason.
3. Programs tab: add or edit a program, set the deadline, mark checked today.
4. Health tab: last GitHub refresh time, rate limit left, failed refreshes.

## Ranking and vote anti-abuse

The default Trending sort counts only trusted votes and lets them fade with time, so a new repo with 10 fresh votes can beat an old repo with 200 stale ones.

### Trending score

Each vote adds a weight w (1 for a trusted account, 0 for an untrusted one). The score is a Hacker News style gravity sort on the listing’s age, plus a small bonus for fresh activity:

```latex
\text{score} = \frac{\sum_{\text{votes in last 30 days}} w}{(\text{age in hours} + 2)^{1.5}} \times (1 + 0.2 \cdot \text{active})
```

where active is 1 if the repo had a commit or the builder updated the stuck-on note in the last 7 days. Recompute every 10 minutes in the cron job and store it on the listing, so page loads only read a number.

### Other sorts

- **New:** newest approved listings first.
- **Top this month / all time:** plain trusted-vote count in that window.
- **Needs help:** listings with help-wanted issues and no PR opened in the last 14 days.

### Who counts as a trusted voter

Check once at sign-in from the public GitHub profile (`GET /user` gives `created_at`, `public_repos`, `followers`), and re-check every 30 days:

- GitHub account at least 30 days old, **and**
- at least 1 public repo or 1 follower.

Votes from accounts that fail are saved with weight 0 and start counting automatically once the account passes. The voter is not told; the button works the same, which gives spammers nothing to test against.

### Abuse limits

| Rule | Limit | Why |
| --- | --- | --- |
| Votes per repo | 1 per GitHub account (unique key on user + listing) | One person, one vote |
| Own repo | Cannot vote | No self-promotion |
| Votes per day | 30 per account | Stops scripts |
| Listings per account | 3 active | Keeps the board varied |
| Re-listing | A removed repo cannot be re-added for 30 days | Stops spam loops |
| Vote spikes | Flag a listing when more than 50% of its votes in 24 hours come from accounts under 90 days old | Catches vote rings; you review in Admin |

All write endpoints also go through Cloudflare’s per-IP rate limiting (a WAF rate limit rule on `/api/*`), so the database is never hammered.

## Sign-in: GitHub only

Use Better Auth yourself (self-hosted) inside your Cloudflare Pages Functions, with GitHub as the only provider and Neon as its database. Neon’s own Neon Auth does support GitHub, but its docs don’t yet cover a Cloudflare setup, so it is the riskier pick today.

### What Neon Auth offers (checked 17 Dec 2026)

- Neon Auth is now called **Managed Better Auth**: a hosted Better Auth that stores users and sessions in a `neon_auth` schema in your own Neon database ([overview](https://neon.com/docs/auth/overview)).
- **GitHub is supported.** It supports six social providers: Google, GitHub, Vercel, Microsoft, Apple and Discord. GitHub needs your own GitHub OAuth app; only Google has shared dev keys ([Set up OAuth](https://neon.com/docs/auth/guides/setup-oauth)).
- **Free up to 60,000 monthly active users per project** on the Free plan ([About Managed Better Auth](https://neon.com/docs/auth/about.md)).
- **Supported frameworks:** Next.js, Vite + React, React Router and TanStack Router. “Standalone frontend + backend” is listed as coming soon, and no page mentions Cloudflare, Workers or edge runtimes ([roadmap](https://neon.com/docs/auth/roadmap.md)).
- A separate backend can verify users with short-lived JWTs (15 minutes, EdDSA, JWKS at `<auth URL>/.well-known/jwks.json`) ([JWT plugin](https://neon.com/docs/auth/guides/plugins/jwt.md)).
- The docs don’t say whether your code can read the user’s GitHub access token, and custom JWT claims aren’t supported.

### Why self-hosted Better Auth is the better fit

| Need | Self-hosted Better Auth | Neon Auth (managed) |
| --- | --- | --- |
| GitHub as the only sign-in | Yes: enable only `socialProviders.github`, leave email and password off | Yes, but you also have to switch off the default Google and email sign-in |
| Runs on Cloudflare | Yes: a documented [Hono + Better Auth on Cloudflare example](https://hono.dev/examples/better-auth-on-cloudflare) uses Neon’s HTTP driver with Drizzle | Not documented for Cloudflare yet |
| Uses Neon | Yes: tables live in your Neon database | Yes: `neon_auth` schema |
| Read the user’s GitHub token (to list their repos and check push access on submit) | Yes: stored in the `account` table | Not documented |
| Run your own code at sign-in (trust check, save `github_login`) | Yes: database hooks and `mapProfileToUser` | Limited: custom hooks not supported yet |
| Cost | Free (runs in your Functions, uses your Neon storage) | Free up to 60,000 monthly active users |

If Neon ships Cloudflare support later, moving is not hard: both are Better Auth with similar tables.

### Setup

1. Create a **GitHub OAuth App** (Settings > Developer settings > OAuth Apps) named open-source.pages.dev, with callback `https://open-source.pages.dev/api/auth/callback/github`. Make a second one for local dev with `http://localhost:8788/api/auth/callback/github`.
2. Scopes: `read:user` and `user:email` only. Better Auth’s docs say `user:email` is required, and private-email users need a fallback via `/user/emails` ([Better Auth GitHub](https://better-auth.com/docs/authentication/github)). Never ask for `repo` scope: you only read public data.
3. In Better Auth: `socialProviders: { github: { clientId, clientSecret, mapProfileToUser } }`, no `emailAndPassword`. Map the GitHub `login`, numeric `id` and `created_at` onto the user row.
4. Database adapter: `drizzleAdapter(drizzle(neon(env.DATABASE_URL)), { provider: 'pg' })`. Build the auth instance per request from `env`, because Workers can’t keep a connection between requests ([Better Auth Cloudflare guide](https://better-auth.com/docs/beta/guides/cloudflare.md)).
5. Set the client IP header to `cf-connecting-ip` so Better Auth’s rate limit sees real IPs (same guide).
6. Sessions: HTTP-only, Secure, SameSite=Lax cookie on the same domain. The static site and `/api/*` are on one origin, so there are no cross-domain cookie problems.
7. Store `GITHUB_CLIENT_SECRET`, `BETTER_AUTH_SECRET` and `DATABASE_URL` as Pages secrets, never in the repo.

GitHub OAuth app tokens have no refresh token and stay valid until revoked or unused for a year (Better Auth GitHub doc). Only use the user’s token while they are on the site (repo picker, push-access check); all background fetching uses your own app token (next sections).

## Data model

Ten app tables sit beside Better Auth’s four (`user`, `session`, `account`, `verification`), all in one Neon Postgres database, managed with Drizzle migrations.

| Table | One row per | Key columns |
| --- | --- | --- |
| `user` (Better Auth, extended) | GitHub account | id, github\_id (unique), github\_login, name, avatar\_url, gh\_created\_at, public\_repos, followers, trusted (bool), trust\_checked\_at, role (user/admin), banned\_at |
| `listings` | Listed repo | id, owner\_user\_id, gh\_repo\_id (unique), full\_name, pitch, stuck\_on, stuck\_on\_updated\_at, help\_types (text\[\]), status (pending/live/hidden/removed), score, vote\_count, trusted\_vote\_count, created\_at, approved\_at, removed\_at |
| `listing_tags` | Tag on a listing | listing\_id, tag (primary key on both) |
| `pinned_issues` | Issue the builder pinned | listing\_id, gh\_issue\_number, position |
| `votes` | Vote | user\_id, listing\_id (primary key on both), weight (0 or 1), created\_at |
| `repo_snapshots` | Listing (cached GitHub stats) | listing\_id, stars, forks, language, open\_issues\_count, open\_prs\_count, last\_commit\_at, archived, etag, fetched\_at |
| `repo_items` | Open issue or PR (cached) | listing\_id, kind (issue/pr), number, title, url, author\_login, labels (text\[\]), comments, created\_at, updated\_at, draft; unique on listing\_id + kind + number |
| `programs` | Sponsor or ambassador program | id, slug, name, company, kind (sponsorship/grant/credits/license/ambassador/creator), audience (text\[\]), benefits, eligibility, how\_to\_apply, apply\_url, source\_url, deadline (date, null = rolling), status (open/closing/closed/paused), last\_checked\_at, checked\_by, notes, created\_at |
| `program_suggestions` | Suggested program | id, user\_id, name, url, note, status (new/accepted/rejected), created\_at |
| `reports` | Report | id, reporter\_user\_id, target\_type (listing/program/user), target\_id, reason, status (open/actioned/dismissed), created\_at |
| `audit_log` | Admin action | id, admin\_user\_id, action, target\_type, target\_id, detail (jsonb), created\_at |

### Indexes and rules

- `listings(status, score desc)` for the Trending board; `listings(status, created_at desc)` for New.
- `votes(listing_id, created_at)` for the 30-day vote window.
- `programs(kind, status, deadline)` for the filters.
- Full-text search: a generated `tsvector` column on listings (full\_name, pitch, stuck\_on, tags) and programs (name, company, benefits), with a GIN index. Postgres search is enough until thousands of rows.
- Deleting a user deletes their votes and listings (cascade). Removed listings keep the row with status `removed` and `removed_at`, so the 30-day re-listing block works.
- `vote_count` and `trusted_vote_count` are kept in sync in the same transaction as the vote insert or delete.

## GitHub API usage

Pages never call GitHub while a visitor waits: a scheduled job copies each listed repo’s stats, open issues and open PRs into Neon every 30 minutes, and pages read only from Neon.

### Which token for what

| Job | Token | Why |
| --- | --- | --- |
| Repo picker and push-access check on Submit | The signed-in user’s OAuth token | Shows their own repos; `GET /repos/{owner}/{repo}` returns their `permissions.push` |
| Trust check at sign-in | The user’s token (`GET /user`) | Gets `created_at`, `public_repos`, `followers` |
| Scheduled refresh of all listings | Your own token (MVP: a fine-grained personal access token with public-repo read only; later: a GitHub App installation token) | Never spends users’ limits; one place to watch |

### Rate limits (from [GitHub’s rate limit docs](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api))

- Unauthenticated: 60 requests an hour per IP, too low to use.
- Personal access token or user token: 5,000 an hour.
- GitHub App installation token: at least 5,000 an hour.
- Secondary limits: no more than 100 concurrent requests and 900 points a minute for REST.
- A conditional request that returns `304 Not Modified` does not count against the primary limit when authenticated ([GitHub best practices](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api)).

### What one refresh costs

Per listing, 2 calls:

1. `GET /repos/{owner}/{repo}` with `If-None-Match: <etag>`: stars, language, archived, pushed date.
2. `GET /repos/{owner}/{repo}/issues?state=open&per_page=100&sort=updated` with its own ETag: returns open issues **and** open PRs (PR rows carry a `pull_request` field), so no separate PR call.

At 500 listings every 30 minutes that is at most 2,000 calls an hour, under the 5,000 budget, and most will be free 304s. Above about 1,000 listings, refresh low-activity repos every 2 hours and trending ones every 15 minutes, or move to GraphQL batching.

### Refresh schedule (Cloudflare Cron Trigger)

- Cron Triggers belong to Cloudflare Workers, so add one small companion Worker (`os-cron`) next to the Pages site, sharing the same code package and Neon database ([Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)).
- `*/10 * * * *`: recompute trending scores (SQL only, no GitHub calls). At launch, fold this into the 30-minute job to save Neon compute hours (see Tech stack).
- `*/30 * * * *`: refresh every listing whose `fetched_at` is older than 30 minutes, 10 requests at a time, and stop early if `x-ratelimit-remaining` drops under 500. Workers Free allows only 50 outbound requests per run (25 listings), so the cron Worker needs Workers Paid, which allows 10,000 per run ([Workers limits](https://developers.cloudflare.com/workers/platform/limits/)).
- `0 3 * * *` (daily): re-run trust checks older than 30 days, mark archived or deleted repos as hidden, flag programs whose deadline has passed.
- On Submit, fetch that one repo right away so the new listing is never empty.

### Webhooks (later)

You can’t get webhooks from repos you don’t own. In phase 3, offer an optional **open-source.pages.dev GitHub App** that builders install on their repo; it sends `issues` and `pull_request` events to `/api/webhooks/github` (signature checked with the webhook secret), and those listings get live updates and a “Live” badge. The cron job stays as the fallback.

## Tech stack

One TypeScript repo: Astro pages on Cloudflare Pages, a Hono API in Pages Functions, Neon Postgres via its HTTP driver, and one small cron Worker.

| Layer | Pick | Why |
| --- | --- | --- |
| Pages and UI | Astro with server rendering on the Cloudflare adapter, small React islands for vote button, filters and submit form | Server-rendered HTML is fast and indexable for SEO; only the interactive bits ship JavaScript |
| Styling | Tailwind CSS + a few shadcn/ui-style components | Quick to build, easy dark mode |
| API | Hono, mounted at `/api/*` in Pages Functions | Tiny, typed, and the Better Auth example above uses it |
| Auth | Better Auth, GitHub provider only | See Sign-in section |
| Database | Neon Postgres, `@neondatabase/serverless` HTTP driver, Drizzle ORM and migrations | Works in Workers without keeping connections open |
| Scheduled jobs | Companion Worker `os-cron` with Cron Triggers | Pages Functions have no cron |
| Caching | Cloudflare cache for board and program pages (60 s for board, 1 hour for programs), purged on admin edits | Most visitors never touch the database |
| Abuse | Cloudflare WAF rate limit rule on `/api/*`, Turnstile on Submit and Suggest | Stops scripts before they reach Neon |
| Images | GitHub avatars and Open Graph images straight from GitHub | No storage needed |
| Errors and logs | Cloudflare Workers Logs; optional Sentry later | Free to start |
| CI | GitHub Actions: typecheck, tests, `drizzle-kit migrate` against a Neon branch, then deploy with Wrangler | Each PR gets a preview deploy and its own Neon branch |

### Environments

- **Production:** `open-source.pages.dev` + Neon `main` branch.
- **Preview:** each PR’s Pages preview URL + a Neon branch created by CI. Note: GitHub OAuth apps allow one callback URL, so sign-in on previews needs a third OAuth app or is tested locally only.
- **Local:** `wrangler pages dev` on port 8788 + a `dev` Neon branch.

### Monthly cost at launch

- Cloudflare Pages: free. Workers Paid: $5 a month minimum, which also covers Pages Functions ([Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)). Needed for the cron refresh and to avoid the Free plan’s 10 ms CPU limit per request.
- Neon: the Free plan gives 1 GB storage and 100 compute hours a month per project, and compute sleeps after 5 minutes idle ([Neon pricing](https://neon.com/pricing)). A cron job every 10 minutes keeps the database awake most of the day, which can use up those hours. So at launch, run the score update and the GitHub refresh together every 30 minutes, keep the database at its smallest size, and move to a paid Neon plan once traffic keeps it awake anyway.
- Domain: none; `open-source.pages.dev` is free if the project name is not already taken (Cloudflare tells you when you create the Pages project).

## Visual design and wireframes

The look is a calm developer tool: dark by default, one green accent for “help wanted”, GitHub-style density, and the stuck-on note always the most visible text on a card.

### Design system

| Token | Dark (default) | Light | Use |
| --- | --- | --- | --- |
| Background | `#0B0F14` | `#FFFFFF` | Page |
| Surface | `#121821` | `#F6F8FA` | Cards, table rows |
| Border | `#232C38` | `#D8DEE4` | 1 px lines |
| Text | `#E6EDF3` | `#1F2328` | Body |
| Muted text | `#8B97A6` | `#59636E` | Meta, dates |
| Accent (brand, vote) | `#3FB950` | `#1A7F37` | Vote arrow, primary buttons, help-wanted chips |
| Warning | `#D29922` | `#9A6700` | Closing-soon deadlines |
| Danger | `#F85149` | `#CF222E` | Closed programs, report |

- **Type:** Inter for UI (14 px body, 13 px meta, 20 / 28 / 36 px headings); JetBrains Mono for repo names and code. Line height 1.5.
- **Spacing:** 4 px grid; cards 16 px padding, 12 px gap; max content width 1120 px.
- **Corners and shadows:** 8 px radius, no heavy shadows; focus ring 2 px accent.
- **Dark mode:** follows the system setting, with a toggle in the header stored in a cookie so server-rendered pages don’t flash.
- **Mobile:** single column under 768 px; filters become a bottom sheet; the vote button moves to the card’s top-right; tables on program pages turn into stacked cards.
- **Accessibility:** contrast at least 4.5:1, every icon button has a label, vote state also shown as text (“Voted”).

### Components

- **Repo card:** vote column (arrow + count) on the left; right side has `owner/repo` in mono, one-line pitch, the stuck-on note in a tinted box (2 lines, then “more”), help-type chips, then a meta row: language dot, stars, open issues, open PRs, last commit (“3 days ago”).
- **Program row:** company logo (favicon), program name, type chip, what you get (one line), deadline chip (green open, amber closing within 14 days, grey rolling, red closed), “Checked 4 days ago”, Apply button.
- **Header:** logo text “open-source”, nav (Board, Sponsors, Ambassadors), search, theme toggle, Add your repo button, GitHub avatar or “Sign in with GitHub”.
- **Empty states:** a short line and a button, never a blank page.

### Wireframes

**Board (`/`):** header; a one-line hero (“Builders who need a hand. Pick one and help.”) with Add your repo; a tab row (Trending, New, Top this month, Needs help) with a language filter and help-type filter on the right; a list of repo cards; a right sidebar on desktop with “Programs closing soon” (5 rows) and a link to Sponsors.

**Repo page (`/r/{owner}/{repo}`):** header row with the big vote button, repo name, pitch, View on GitHub button; stats strip (stars, language, last commit, open issues, open PRs); the stuck-on box full width with “updated 2 days ago”; tabs Issues and PRs, each a compact list (title, labels, age, comments); right column with builder’s avatar, other listings, Report link.

**Submit (`/submit`):** a 3-step form on one page: pick repo (dropdown of your public repos or paste URL, with a live check list: public, not a fork, active, you have push access), describe (pitch, stuck-on, help types, tags), pin issues (checkbox list of help-wanted issues); a live preview of the card on the right; Publish button.

**Sponsors (`/sponsors`) and Ambassadors (`/ambassadors`):** title and one-line intro with “Last full review: {date}”; filter bar (type, audience, status, sort by deadline or recently checked); program rows; Suggest a program button at the bottom.

**Program detail (`/programs/{slug}`):** name and company, key facts in a 4-cell grid (type, who it’s for, what you get, deadline), sections for eligibility and how to apply, official link, last checked date, Report outdated link.

**Profile (`/u/{login}`):** avatar, login, GitHub link, joined date; list of their repo cards; “Voted for 23 repos” count (the list stays private).

**Admin (`/admin`):** left tabs (Queue, Reports, Programs, Health); each tab is a table with row actions.

## Moderation and spam

Most spam is stopped by the submit rules and the trust check, so you should only need about 10 minutes a day in the admin queue.

- **Auto-approve** listings from trusted accounts whose repo passes the submit checks; everything else goes to the queue.
- **Hold for review** when the repo is under 7 days old, has no README, or the pitch contains links, crypto or giveaway words (a short blocklist you can edit).
- **Reports:** any signed-in user can report a listing or program (spam, not open source, abandoned, wrong info, harmful). 3 reports from trusted users hide a listing until you review it.
- **Auto-hide** listings whose repo is archived, deleted or made private, or has had no commit and no stuck-on update for 120 days. The builder gets an “inactive” label first at 60 days and can bring it back with one click.
- **Bans:** banning a user hides their listings, sets their votes to weight 0 and blocks sign-in; logged in the audit log.
- **Rules page** (`/rules`): open-source licence required, one repo per listing, no paid-product ads, be kind in your stuck-on note. Link it from Submit.
- **Content safety:** stuck-on notes are plain text only (no HTML, links rendered as text), so nothing can inject scripts.

## Sponsor and ambassador listings

You write every program listing yourself from the program’s own page, and each one shows the date you last checked it; a listing not checked in 45 days shows “may be out of date”.

### How programs get added

1. **You seed 30 to 50 programs** before launch, starting with the ones you have applied to, since you know their forms first-hand.
2. **Users suggest** programs with a name, link and note; they land in the admin queue. You check the official page, then publish.
3. Every listing links to the program’s own page (`source_url`) and never to a third-party list.

### How they stay current

- **Re-check cycle:** the daily cron puts programs on your admin “Re-check” list when `last_checked_at` is over 30 days, the deadline is within 7 days, or someone clicked Report outdated.
- **Page-change watch (phase 2):** the cron fetches each `source_url` once a day, stores a hash of the visible text, and flags the program when the hash changes. You still read the page before editing.
- **Deadlines:** a past deadline flips status to Closed automatically. Rolling programs show “Rolling”. Cohort programs that are closed now show “Closed, reopens later” with a Notify me button (phase 3, email or GitHub-login watchlist).
- **Mark checked:** one button in admin sets `last_checked_at` to today even when nothing changed.

### Example listings, checked 17 Dec 2026

| Program | Type | What you get | Who it’s for | Status |
| --- | --- | --- | --- | --- |
| [Neon Open Source Program](https://neon.com/programs/open-source) | Sponsorship | GitHub Sponsors payments for a 6-month term, Neon credits, AI Gateway credits, private maintainer Discord | Public repos under an OSI-approved licence, actively maintained, on GitHub Sponsors; project doesn’t need to use Neon | Open, no deadline listed |
| [Vercel Open Source Program](https://vercel.com/open-source-program) | Credits | $3,600 Vercel credits over 3 years, OSS Starter Pack | Actively maintained projects hosted on or meant for Vercel | Closed (“Applications are currently closed”) |
| [Sentry for Open Source](https://sentry.io/for/open-source) | Free plan | Free sponsored account with large monthly limits (5M errors, 1B spans) and Business features | Open-source projects, permissive licence suggested | Open, apply on the page |
| [GitHub Sponsors](https://docs.github.com/en/sponsors/receiving-sponsorships-through-github-sponsors/about-github-sponsors-for-open-source-contributors) | Sponsorship platform | Recurring or one-time payments; no fee on sponsorships from personal accounts | Any open-source contributor in a supported region | Open, waitlist in unsupported regions |
| [GitKraken Ambassadors](https://www.gitkraken.com/ambassador) | Ambassador | GitKraken Advanced, swag, site feature, Slack access (by tier) | GitKraken users who make content; 2+ pieces per quarter | Open, apply on the page |

Programs you have already applied to (GitKraken, Neon, Meshy, Krea, Scenario and others) make good first listings, because you can add first-hand notes on the form and wait time.

## SEO and launch plan

Launch the sponsors and ambassadors pages first, because they bring search traffic from day one, then open the repo board two weeks later with 30+ seeded repos.

### SEO

- Server-rendered pages with a real `<title>` and description per page, e.g. “Neon Open Source Program: what you get and how to apply (checked Dec 2026)”.
- One page per program (`/programs/{slug}`) and per repo, so each can rank on its own name.
- Collection pages for searches people type: `/sponsors/credits`, `/sponsors/for-students`, `/ambassadors/developer-tools`, `/sponsors/closing-soon`.
- Structured data: `ItemList` on list pages, `SoftwareSourceCode` on repo pages, `dateModified` = last checked.
- `sitemap.xml` generated from the database, `robots.txt`, canonical URLs.
- Open Graph images: a generated card per repo (name, stuck-on line, votes) so shares on X look good.
- A public JSON feed and RSS of new programs; developers link to things they can use.

### Launch steps

1. **Week 0:** seed 30+ programs and invite 10 to 15 build-in-public builders you know to list repos privately; list Gitropolis and maskit yourself.
2. **Week 1, sponsors launch:** X thread “I applied to a dozen open-source sponsor and ambassador programs. Here is the full list with deadlines” linking the page; post on Reddit r/opensource and Indie Hackers; submit to awesome lists that accept links.
3. **Week 3, board launch:** Product Hunt and Hacker News “Show HN”, with the angle “builders say what they’re stuck on, you help”. Tag listed builders so they share their own card.
4. **Every week:** a “5 repos that need a hand” post on X and the site, plus “programs closing this week”.
5. **Badge:** an embeddable “Listed on open-source.pages.dev” badge (SVG with live vote count) for READMEs; every badge is a backlink.

## Build order

Build in 4 phases; phase 1 (sponsors pages + GitHub sign-in) is about 1 week of evenings, and the board MVP about 2 more.

### Phase 0: setup (1 to 2 evenings)

- [ ] Create the Cloudflare Pages project `open-source` and confirm the `open-source.pages.dev` name is yours
- [ ] Neon project with `main` and `dev` branches; Drizzle schema and first migration
- [ ] Astro + Hono + Tailwind skeleton, header, dark mode, deploy from GitHub
- [ ] Two GitHub OAuth apps (prod, local) and Better Auth with GitHub only; sign in, sign out, `/me`

### Phase 1: programs pages (gate: 30 programs, each checked)

- [ ] `programs` table, admin Programs tab (add, edit, mark checked)
- [ ] `/sponsors`, `/ambassadors`, `/programs/{slug}` with filters, deadline chips, last-checked dates
- [ ] Suggest a program and Report outdated, both into the admin queue
- [ ] Sitemap, meta tags, Open Graph
- [ ] Launch the programs pages

### Phase 2: repo board MVP (gate: 30 seeded repos, refresh job running for 3 days without errors)

- [ ] Submit flow with repo picker, push-access check, stuck-on note, help types, tags
- [ ] Trust check at sign-in; votes with one-per-account, no self-votes, daily cap
- [ ] Cron Worker: GitHub refresh with ETags, trending score
- [ ] Board with Trending, New, Top, Needs help; repo page with issues and PRs tabs
- [ ] Admin queue, reports, bans, audit log; Turnstile and WAF rate limit
- [ ] Launch the board

### Phase 3: growth

- [ ] README badge and generated Open Graph cards per repo
- [ ] Optional GitHub App for live webhooks on opted-in repos
- [ ] Page-change watch for program pages
- [ ] Weekly “needs a hand” digest page and RSS
- [ ] Notify me when a closed program reopens

### Not in the MVP

Comments, chat, payments or bounties, non-GitHub repos, and other sign-in methods. GitHub already has issues and discussions; the site points there.

## Open questions for Ajit

- [ ] Is the `open-source` Pages project name free? If not, which fallback name (for example `opensource-board.pages.dev`), or a custom domain later?
- [ ] Are you OK paying $5 a month for Workers Paid from launch, so the cron refresh works?
- [ ] Should votes from untrusted accounts be silently weighted 0 (this plan) or blocked with a message?
- [ ] Can builders list repos they don’t own but contribute to (with push access), or only their own?
- [ ] Do you want non-code help types such as “AI credits” or “design” at launch, or code help only?
- [ ] Should profiles show which repos someone voted for, or keep votes private?
- [ ] Will you be the only admin, or add one or two trusted moderators?
- [ ] Is the site itself open source (its own listing on day one)?

## Sources

All opened on 17 Dec 2026.

- [Neon: Managed Better Auth overview](https://neon.com/docs/auth/overview)
- [Neon: Set up OAuth](https://neon.com/docs/auth/guides/setup-oauth)
- [Neon: Managed Better Auth roadmap](https://neon.com/docs/auth/roadmap.md)
- [Neon: About Managed Better Auth (pricing)](https://neon.com/docs/auth/about.md)
- [Neon: JWT plugin](https://neon.com/docs/auth/guides/plugins/jwt.md)
- [Neon pricing](https://neon.com/pricing)
- [Better Auth: GitHub provider](https://better-auth.com/docs/authentication/github)
- [Better Auth: Cloudflare guide](https://better-auth.com/docs/beta/guides/cloudflare.md)
- [Hono: Better Auth on Cloudflare](https://hono.dev/examples/better-auth-on-cloudflare)
- [GitHub: REST API rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)
- [GitHub: REST API best practices](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api)
- [Cloudflare: Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Cloudflare: Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [Cloudflare: Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)
