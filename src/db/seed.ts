import { eq } from 'drizzle-orm';
import { getDb, schema } from './index';
import { DEMO_LISTINGS, SEED_PROGRAMS } from './seed-data';

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('DATABASE_URL is not set. Set it in .env or run via `npx neon-env run -- npm run db:seed`.');
    process.exit(1);
  }

  const db = getDb(databaseUrl);

  console.log(`Seeding ${SEED_PROGRAMS.length} sponsor & ambassador programs...`);
  for (const prog of SEED_PROGRAMS) {
    await db
      .insert(schema.programs)
      .values({
        slug: prog.slug,
        name: prog.name,
        company: prog.company,
        kind: prog.kind,
        audience: prog.audience,
        benefits: prog.benefits,
        eligibility: prog.eligibility,
        howToApply: prog.howToApply,
        applyUrl: prog.applyUrl,
        sourceUrl: prog.sourceUrl,
        deadline: prog.deadline,
        status: prog.status,
        lastCheckedAt: new Date(prog.lastCheckedAt),
        checkedBy: prog.checkedBy,
        notes: prog.notes ?? null,
      })
      .onConflictDoUpdate({
        target: schema.programs.slug,
        set: {
          name: prog.name,
          company: prog.company,
          kind: prog.kind,
          audience: prog.audience,
          benefits: prog.benefits,
          eligibility: prog.eligibility,
          howToApply: prog.howToApply,
          applyUrl: prog.applyUrl,
          sourceUrl: prog.sourceUrl,
          deadline: prog.deadline,
          status: prog.status,
          lastCheckedAt: new Date(prog.lastCheckedAt),
          checkedBy: prog.checkedBy,
          notes: prog.notes ?? null,
        },
      });
  }

  console.log(`Seeding ${DEMO_LISTINGS.length} starter repositories...`);
  for (const repo of DEMO_LISTINGS) {
    const userId = `seed-${repo.ownerLogin.toLowerCase()}`;
    await db
      .insert(schema.user)
      .values({
        id: userId,
        name: repo.ownerLogin,
        email: `${repo.ownerLogin.toLowerCase()}@seed.open-source.pages.dev`,
        emailVerified: true,
        githubLogin: repo.ownerLogin,
        avatarUrl: repo.ownerAvatarUrl,
        trusted: true,
        role: repo.ownerLogin.toLowerCase() === 'ajitgupta' ? 'admin' : 'user',
      })
      .onConflictDoNothing({ target: schema.user.id });

    const existing = await db
      .select({ id: schema.listings.id })
      .from(schema.listings)
      .where(eq(schema.listings.fullName, repo.fullName))
      .limit(1);

    let listingId = existing[0]?.id;
    if (!listingId) {
      const [inserted] = await db
        .insert(schema.listings)
        .values({
          ownerUserId: userId,
          ghRepoId: 900000 + repo.id,
          fullName: repo.fullName,
          pitch: repo.pitch,
          stuckOn: repo.stuckOn,
          stuckOnUpdatedAt: new Date(repo.stuckOnUpdatedAt),
          helpTypes: repo.helpTypes,
          status: 'live',
          score: repo.score,
          voteCount: repo.voteCount,
          trustedVoteCount: repo.trustedVoteCount,
          createdAt: new Date(repo.createdAt),
          approvedAt: new Date(repo.createdAt),
        })
        .returning({ id: schema.listings.id });
      listingId = inserted.id;
    }

    for (const tag of repo.tags) {
      await db
        .insert(schema.listingTags)
        .values({ listingId, tag })
        .onConflictDoNothing();
    }

    await db
      .insert(schema.repoSnapshots)
      .values({
        listingId,
        stars: repo.stars,
        forks: repo.forks,
        language: repo.language,
        licenseName: repo.licenseName,
        openIssuesCount: repo.openIssuesCount,
        openPrsCount: repo.openPrsCount,
        lastCommitAt: new Date(repo.lastCommitAt),
        archived: false,
        fetchedAt: new Date(repo.fetchedAt),
      })
      .onConflictDoNothing({ target: schema.repoSnapshots.listingId });

    for (const item of repo.items) {
      await db
        .insert(schema.repoItems)
        .values({
          listingId,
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
        })
        .onConflictDoNothing();
    }
  }

  console.log('Seed completed successfully.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
