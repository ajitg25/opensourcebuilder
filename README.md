# open-source.pages.dev

Stuck on your side project? Post your GitHub repo, say what you're stuck on, showcase open issues & PRs, and let the community vote and push it forward — plus a verified directory of open-source sponsorships, AI/cloud credits, and ambassador programs.

## Stack
- **Astro (SSR on Cloudflare Pages)** + React islands + Tailwind CSS
- **Hono** API mounted at `/api/*` (`src/pages/api/[...path].ts`)
- **Better Auth** (GitHub-only sign-in)
- **Neon Postgres** + **Drizzle ORM** (`src/db/schema.ts`, `drizzle/0000_init.sql`)
- **Cloudflare Cron Worker** (`workers/os-cron`) for scheduled GitHub ETag refreshes & trending score updates

## Local Development
1. Copy `.dev.vars.example` to `.dev.vars` and fill in `DATABASE_URL`, `BETTER_AUTH_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and `ADMIN_GITHUB_LOGINS`.
   *(Note: Even before configuring `.dev.vars`, `npm run dev` runs cleanly in Preview Mode with seeded programs and sample repos.)*
2. Apply the initial schema to Neon and seed the 30+ sponsor & ambassador programs:
   ```bash
   psql "$DATABASE_URL" -f drizzle/0000_init.sql
   npm run db:seed
   ```
3. Start dev server:
   ```bash
   npm run dev
   ```
4. Build & preview with Wrangler:
   ```bash
   npm run build
   npm run preview
   ```

## Deploy
- **Pages:** `npx wrangler pages deploy ./dist --project-name open-source`
- **Cron Worker:** `npx wrangler deploy --config workers/os-cron/wrangler.toml`
