import type { APIRoute } from 'astro';
import { getProgramsList } from '@/lib/data';
import { resolveEnv } from '@/lib/env';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const GET: APIRoute = async ({ locals }) => {
  const env = resolveEnv(locals.runtime?.env);
  const { programs } = await getProgramsList(env, { group: 'all', sort: 'checked' });

  const items = programs
    .slice(0, 50)
    .map(
      (p) => `  <item>
    <title>${escapeXml(`${p.name} (${p.company})`)}</title>
    <link>https://opensourcebuilder.pages.dev/programs/${escapeXml(p.slug)}</link>
    <guid>https://opensourcebuilder.pages.dev/programs/${escapeXml(p.slug)}</guid>
    <description>${escapeXml(p.benefits)}</description>
    <pubDate>${new Date(p.lastCheckedAt).toUTCString()}</pubDate>
  </item>`
    )
    .join('\n');

  const rss = `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0">
<channel>
  <title>opensourcebuilder.pages.dev — Sponsors &amp; Ambassadors</title>
  <link>https://opensourcebuilder.pages.dev/sponsors</link>
  <description>Verified open-source sponsorships, grants, AI credits, and ambassador programs.</description>
${items}
</channel>
</rss>`;

  return new Response(rss, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
