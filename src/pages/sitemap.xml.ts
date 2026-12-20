import type { APIRoute } from 'astro';
import { getBoardListings, getProgramsList } from '@/lib/data';
import { resolveEnv } from '@/lib/env';

export const GET: APIRoute = async ({ locals }) => {
  const env = resolveEnv(locals.runtime?.env);
  const [{ listings }, { programs }] = await Promise.all([
    getBoardListings(env, { tab: 'trending' }),
    getProgramsList(env, { group: 'all' }),
  ]);

  const staticPaths = [
    '/',
    '/projects',
    '/sponsors',
    '/sponsors/credits',
    '/sponsors/for-students',
    '/sponsors/closing-soon',
    '/ambassadors',
    '/ambassadors/developer-tools',
    '/ambassadors/for-students',
    '/rules',
  ];

  const urls = [
    ...staticPaths.map((p) => `<url><loc>https://opensourcebuilder.pages.dev${p}</loc></url>`),
    ...programs.map(
      (p) =>
        `<url><loc>https://opensourcebuilder.pages.dev/programs/${p.slug}</loc><lastmod>${p.lastCheckedAt.slice(0, 10)}</lastmod></url>`
    ),
    ...listings.map(
      (l) =>
        `<url><loc>https://opensourcebuilder.pages.dev/r/${l.fullName}</loc><lastmod>${l.fetchedAt.slice(0, 10)}</lastmod></url>`
    ),
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
