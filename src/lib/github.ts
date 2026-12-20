export interface ParsedRepo {
  owner: string;
  repo: string;
  fullName: string;
}

export function parseGitHubRepoInput(input: string): ParsedRepo | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(
    /^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git|\/.*)?$/i
  );
  if (urlMatch) {
    return {
      owner: urlMatch[1],
      repo: urlMatch[2],
      fullName: `${urlMatch[1]}/${urlMatch[2]}`,
    };
  }

  const slugMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (slugMatch) {
    return {
      owner: slugMatch[1],
      repo: slugMatch[2],
      fullName: `${slugMatch[1]}/${slugMatch[2]}`,
    };
  }

  return null;
}

function ghHeaders(token?: string, etag?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'opensourcebuilder.pages.dev',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (etag) headers['If-None-Match'] = etag;
  return headers;
}

export interface GitHubRepoMeta {
  id: number;
  fullName: string;
  ownerLogin: string;
  ownerAvatarUrl: string;
  description: string | null;
  isPrivate: boolean;
  fork: boolean;
  archived: boolean;
  stars: number;
  forks: number;
  language: string | null;
  licenseSpdx: string | null;
  pushedAt: string;
  createdAt: string;
  hasPushAccess: boolean;
  hasReadme: boolean;
  etag: string | null;
}

export interface GitHubIssueOrPr {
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
}

export interface GitHubSubmitCheckResult {
  ok: boolean;
  notAccessibleOrPrivate?: boolean;
  repo?: GitHubRepoMeta;
  items: GitHubIssueOrPr[];
  checks: {
    existsAndPublic: boolean;
    hasOpenSourceLicense: boolean;
    notFork: boolean;
    notArchived: boolean;
    activeLast90Days: boolean;
    hasPushAccess: boolean;
  };
  error?: string;
}

export async function listUserPublicRepos(userToken: string) {
  const res = await fetch(
    'https://api.github.com/user/repos?visibility=public&affiliation=owner,collaborator&sort=updated&per_page=50',
    { headers: ghHeaders(userToken) }
  );
  if (!res.ok) return [];
  const data = (await res.json()) as Array<{
    id: number;
    full_name: string;
    description: string | null;
    fork: boolean;
    archived: boolean;
    stargazers_count: number;
    language: string | null;
    license: { spdx_id?: string; name?: string } | null;
    pushed_at: string;
  }>;
  return data
    .filter((r) => !r.fork && !r.archived)
    .map((r) => ({
      id: r.id,
      fullName: r.full_name,
      description: r.description,
      stars: r.stargazers_count,
      language: r.language,
      license: r.license?.spdx_id ?? r.license?.name ?? null,
      pushedAt: r.pushed_at,
    }));
}

export async function checkRepoForSubmit(
  fullName: string,
  userToken?: string | null,
  userLogin?: string | null,
  skipPushCheck = false
): Promise<GitHubSubmitCheckResult> {
  const emptyChecks = {
    existsAndPublic: false,
    hasOpenSourceLicense: false,
    notFork: false,
    notArchived: false,
    activeLast90Days: false,
    hasPushAccess: false,
  };

  const repoRes = await fetch(`https://api.github.com/repos/${fullName}`, {
    headers: ghHeaders(userToken ?? undefined),
  });

  if (!repoRes.ok) {
    return {
      ok: false,
      notAccessibleOrPrivate: repoRes.status === 404,
      items: [],
      checks: emptyChecks,
      error:
        repoRes.status === 404
          ? 'Repository not found or private. If this is a private repo, switch to Private above.'
          : `GitHub API returned ${repoRes.status}.`,
    };
  }

  const raw = (await repoRes.json()) as {
    id: number;
    full_name: string;
    private: boolean;
    fork: boolean;
    archived: boolean;
    description: string | null;
    stargazers_count: number;
    forks_count: number;
    language: string | null;
    license: { spdx_id?: string; name?: string } | null;
    pushed_at: string;
    created_at: string;
    permissions?: { push?: boolean; admin?: boolean; maintain?: boolean };
    owner: { login: string; avatar_url: string };
  };

  const readmeRes = await fetch(`https://api.github.com/repos/${raw.full_name}/readme`, {
    method: 'HEAD',
    headers: ghHeaders(userToken ?? undefined),
  });

  const pushedMs = new Date(raw.pushed_at).getTime();
  const ninetyDaysAgo = Date.now() - 90 * 86_400_000;
  const licenseName = raw.license?.spdx_id && raw.license.spdx_id !== 'NOASSERTION'
    ? raw.license.spdx_id
    : raw.license?.name ?? null;

  const isOwner = Boolean(userLogin && raw.owner.login.toLowerCase() === userLogin.toLowerCase());
  const hasPush = skipPushCheck
    ? true
    : Boolean(raw.permissions?.push || raw.permissions?.admin || raw.permissions?.maintain || isOwner);

  const checks = {
    existsAndPublic: !raw.private,
    hasOpenSourceLicense: Boolean(licenseName),
    notFork: !raw.fork,
    notArchived: !raw.archived,
    activeLast90Days: pushedMs >= ninetyDaysAgo,
    hasPushAccess: hasPush,
  };

  const items = await fetchRepoOpenItems(raw.full_name, userToken ?? undefined);

  const ok = Object.values(checks).every(Boolean);

  return {
    ok,
    notAccessibleOrPrivate: raw.private,
    repo: {
      id: raw.id,
      fullName: raw.full_name,
      ownerLogin: raw.owner.login,
      ownerAvatarUrl: raw.owner.avatar_url,
      description: raw.description,
      isPrivate: raw.private,
      fork: raw.fork,
      archived: raw.archived,
      stars: raw.stargazers_count,
      forks: raw.forks_count,
      language: raw.language,
      licenseSpdx: licenseName,
      pushedAt: raw.pushed_at,
      createdAt: raw.created_at,
      hasPushAccess: hasPush,
      hasReadme: readmeRes.ok,
      etag: repoRes.headers.get('etag'),
    },
    items: items.items,
    checks,
  };
}

export async function fetchRepoOpenItems(
  fullName: string,
  token?: string,
  issuesEtag?: string | null
): Promise<{
  notModified: boolean;
  items: GitHubIssueOrPr[];
  issuesEtag: string | null;
  rateLimitRemaining: number | null;
}> {
  const issuesRes = await fetch(
    `https://api.github.com/repos/${fullName}/issues?state=open&per_page=100&sort=updated`,
    { headers: ghHeaders(token, issuesEtag) }
  );

  const remHeader = issuesRes.headers.get('x-ratelimit-remaining');
  const rateLimitRemaining = remHeader !== null ? Number(remHeader) : null;

  if (issuesRes.status === 304) {
    return {
      notModified: true,
      items: [],
      issuesEtag: issuesEtag ?? null,
      rateLimitRemaining,
    };
  }

  if (!issuesRes.ok) {
    throw new Error(`GitHub issues fetch failed (${issuesRes.status}) for ${fullName}`);
  }

  const rawIssues = (await issuesRes.json()) as Array<{
    number: number;
    title: string;
    html_url: string;
    user: { login: string } | null;
    labels: Array<{ name?: string }>;
    comments: number;
    created_at: string;
    updated_at: string;
    pull_request?: unknown;
    draft?: boolean;
  }>;

  const hasPrs = rawIssues.some((item) => Boolean(item.pull_request));
  const draftMap = new Map<number, boolean>();

  if (hasPrs) {
    const pullsRes = await fetch(
      `https://api.github.com/repos/${fullName}/pulls?state=open&per_page=100`,
      { headers: ghHeaders(token) }
    );
    if (pullsRes.ok) {
      const pulls = (await pullsRes.json()) as Array<{
        number: number;
        draft?: boolean;
        requested_reviewers?: unknown[];
      }>;
      for (const pr of pulls) {
        draftMap.set(pr.number, Boolean(pr.draft));
      }
    }
  }

  const items: GitHubIssueOrPr[] = rawIssues.map((row) => {
    const isPr = Boolean(row.pull_request);
    const isDraft = isPr ? (draftMap.get(row.number) ?? Boolean(row.draft)) : false;
    return {
      kind: isPr ? 'pr' : 'issue',
      number: row.number,
      title: row.title,
      url: row.html_url,
      authorLogin: row.user?.login ?? 'ghost',
      labels: row.labels.map((l) => l.name ?? '').filter(Boolean),
      comments: row.comments,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      draft: isDraft,
      needsReview: isPr && !isDraft && row.comments === 0,
    };
  });

  return {
    notModified: false,
    items,
    issuesEtag: issuesRes.headers.get('etag'),
    rateLimitRemaining,
  };
}

export async function refreshRepoFromGitHub(
  fullName: string,
  options: { token?: string; etag?: string | null; issuesEtag?: string | null }
) {
  const repoRes = await fetch(`https://api.github.com/repos/${fullName}`, {
    headers: ghHeaders(options.token, options.etag),
  });

  const remHeader = repoRes.headers.get('x-ratelimit-remaining');
  const rateLimitRemaining = remHeader !== null ? Number(remHeader) : null;

  let repoNotModified = false;
  let repoData: {
    stars: number;
    forks: number;
    language: string | null;
    licenseName: string | null;
    lastCommitAt: string;
    archived: boolean;
    private: boolean;
    etag: string | null;
  } | null = null;

  if (repoRes.status === 304) {
    repoNotModified = true;
  } else if (repoRes.status === 404) {
    return {
      deletedOrPrivate: true,
      rateLimitRemaining,
    };
  } else if (!repoRes.ok) {
    throw new Error(`GitHub repo fetch failed (${repoRes.status}) for ${fullName}`);
  } else {
    const raw = (await repoRes.json()) as {
      stargazers_count: number;
      forks_count: number;
      language: string | null;
      license: { spdx_id?: string; name?: string } | null;
      pushed_at: string;
      archived: boolean;
      private: boolean;
    };
    repoData = {
      stars: raw.stargazers_count,
      forks: raw.forks_count,
      language: raw.language,
      licenseName:
        raw.license?.spdx_id && raw.license.spdx_id !== 'NOASSERTION'
          ? raw.license.spdx_id
          : raw.license?.name ?? null,
      lastCommitAt: raw.pushed_at,
      archived: raw.archived,
      private: raw.private,
      etag: repoRes.headers.get('etag'),
    };
  }

  const itemsResult = await fetchRepoOpenItems(fullName, options.token, options.issuesEtag);

  return {
    deletedOrPrivate: repoData?.private ?? false,
    repoNotModified,
    repoData,
    itemsNotModified: itemsResult.notModified,
    items: itemsResult.items,
    issuesEtag: itemsResult.issuesEtag,
    rateLimitRemaining: itemsResult.rateLimitRemaining ?? rateLimitRemaining,
  };
}
