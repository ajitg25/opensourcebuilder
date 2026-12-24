# opensourcebuilder

**Stuck on your side project? Send up a flare.**

Post your GitHub repo and the one thing blocking you. Builders who can help will find it, vote on it and pick up your open issues and pull requests. There is also a directory of sponsorships, credits, grants and ambassador programs for open-source builders.

**Live site: [opensourcebuilder.pages.dev](https://opensourcebuilder.pages.dev)**

## Links

| Page | What it is for |
| --- | --- |
| [Projects](https://opensourcebuilder.pages.dev/projects) | Browse repos that need help, by type of help |
| [Send a flare](https://opensourcebuilder.pages.dev/submit) | List your own repo |
| [Sponsors](https://opensourcebuilder.pages.dev/sponsors) | Sponsorships, grants, credits and free licenses |
| [Ambassadors](https://opensourcebuilder.pages.dev/ambassadors) | Ambassador and creator programs |
| [Programs as JSON](https://opensourcebuilder.pages.dev/api/programs.json) | The whole directory, for your own tools |
| [Project rules](https://opensourcebuilder.pages.dev/rules) | What can be listed |
| [Issues](https://github.com/ajitg25/opensourcebuilder/issues) | Report a bug or ask for a feature |
| [@unfiltered_ajit](https://x.com/unfiltered_ajit) | Contact on X |

## What it does

**Flares (project listings)**

- Sign in with GitHub, pick a repo, say what you are stuck on and choose the help you need: code, design, testing, docs, feedback, AI credits or infra.
- Each listing shows the repo's stars, language, open issues and open pull requests. You can pin the issues you most want help with.
- Visitors can vote and leave a short comment. Trending favors recent votes and gives active projects a small boost.
- Listings that look risky, such as repos under 7 days old or without a README, wait for an admin to review them.

**Program directory**

- Starts with 30 programs. Each has its benefits, eligibility, how to apply, deadline, official source link and the date it was last checked.
- Programs are checked by hand. Anyone can suggest a new one or report one as outdated.

**Scheduled jobs** (`workers/os-cron`)

- Every 30 minutes: refresh GitHub data and recalculate trending scores.
- Every day: close programs past their deadline, mark programs for a re-check when they were last checked over 30 days ago or close within 7 days, and hide listings with no activity for 120 days.

## Tech stack

- [Astro](https://astro.build) with server rendering on [Cloudflare Pages](https://pages.cloudflare.com), React components and Tailwind CSS
- [Hono](https://hono.dev) for the API, served under `/api/*`
- [Better Auth](https://www.better-auth.com) for GitHub sign-in
- [Neon](https://neon.com) Postgres with [Drizzle ORM](https://orm.drizzle.team)
- A [Cloudflare Worker](https://developers.cloudflare.com/workers/configuration/cron-triggers/) for the scheduled jobs

## Project structure

```text
src/
  pages/          Site pages, plus api/[...path].ts, which hands requests to Hono
  components/     Astro and React components
  layouts/        Shared page layout
  api/app.ts      All API routes: listings, votes, programs, reports, admin
  db/             Database schema, seed script and the starting programs
  lib/            GitHub, sign-in, ranking, analytics and data helpers
  middleware.ts   Counts page views
workers/os-cron/  Scheduled jobs, deployed as a separate Worker
drizzle/          SQL migrations, in order
launch-video/     Launch video and its editable HyperFrames project
.github/          Deploys to Cloudflare Pages on every push to main
```

## Run it locally

You need Node.js 22.

```bash
git clone https://github.com/ajitg25/opensourcebuilder.git
cd opensourcebuilder
npm install
npm run dev
```

Without a database, the program directory shows the built-in programs. For listings, voting and sign-in, set up the rest:

1. Copy `.dev.vars.example` to `.dev.vars` and fill in your values. You need a Neon database and a GitHub OAuth app.
2. Create the tables and add the starting data. Use your own database, not a shared one:

   ```bash
   export DATABASE_URL="your-neon-connection-string"
   for f in drizzle/*.sql; do psql "$DATABASE_URL" -f "$f"; done
   npm run db:seed
   ```

3. Build and preview. This runs on `http://localhost:8788`, the address the example sign-in settings use:

   ```bash
   npm run build
   npm run preview
   ```

Run `npm run check` before you open a pull request.

## Deploy

- **Site:** every push to `main` is checked, built and deployed by [GitHub Actions](.github/workflows/deploy.yml).
- **Scheduled jobs:** deployed by hand with `npx wrangler deploy --config workers/os-cron/wrangler.toml`. The Worker needs the `DATABASE_URL` and `GITHUB_TOKEN` secrets.

## Contributing

Pick an [open issue](https://github.com/ajitg25/opensourcebuilder/issues) or open a new one, then send a pull request. To add a program, use the suggestion form on the site and include the official link.

## License

[MIT](LICENSE)
