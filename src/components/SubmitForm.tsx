import { CheckCircle2, Circle, AlertCircle, Loader2, Search, ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { HelpType } from '@/db/schema';
import type { GitHubSubmitCheckResult } from '@/lib/github';

interface UserRepoOption {
  id: number;
  fullName: string;
  description: string | null;
  stars: number;
  language: string | null;
  license: string | null;
}

const HELP_TYPES: Array<{ id: HelpType; label: string }> = [
  { id: 'code', label: 'Code' },
  { id: 'ai-credits', label: 'AI Credits' },
  { id: 'design', label: 'Design' },
  { id: 'testing', label: 'Testing' },
  { id: 'docs', label: 'Docs' },
  { id: 'feedback', label: 'Feedback' },
  { id: 'infra', label: 'Infra' },
];

export default function SubmitForm({
  userLogin,
  initialXHandle = null,
  authEnabled = false,
  initialRepo = '',
}: {
  userLogin: string | null;
  initialXHandle?: string | null;
  authEnabled?: boolean;
  initialRepo?: string;
}) {
  const [userRepos, setUserRepos] = useState<UserRepoOption[]>([]);
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [repoInput, setRepoInput] = useState(initialRepo);
  const [repoMenuOpen, setRepoMenuOpen] = useState(false);
  const [isFilteringRepos, setIsFilteringRepos] = useState(false);
  const repoPickerRef = useRef<HTMLDivElement>(null);
  const [languageInput, setLanguageInput] = useState('');
  const [githubHandle, setGithubHandle] = useState(userLogin ?? '');
  const [xHandle, setXHandle] = useState(initialXHandle ?? '');
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<GitHubSubmitCheckResult | null>(null);

  const [pitch, setPitch] = useState('');
  const [stuckOn, setStuckOn] = useState('');
  const [helpTypes, setHelpTypes] = useState<HelpType[]>(['code']);
  const [tagsText, setTagsText] = useState('');
  const [pinnedIssues, setPinnedIssues] = useState<number[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ fullName: string; status: string } | null>(null);

  useEffect(() => {
    if (!authEnabled || !userLogin) return;
    fetch('/api/me/repos')
      .then((r) => (r.ok ? (r.json() as Promise<{ repos?: UserRepoOption[] }>) : Promise.resolve({ repos: [] })))
      .then((data) => {
        if (Array.isArray(data.repos)) setUserRepos(data.repos);
      })
      .catch(() => {});
  }, [authEnabled, userLogin]);

  useEffect(() => {
    if (!repoMenuOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (repoPickerRef.current && !repoPickerRef.current.contains(e.target as Node)) {
        setRepoMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [repoMenuOpen]);

  const filteredUserRepos = isFilteringRepos
    ? userRepos.filter((r) => {
        const q = repoInput.trim().toLowerCase();
        if (!q) return true;
        return (
          r.fullName.toLowerCase().includes(q) ||
          (r.language ?? '').toLowerCase().includes(q) ||
          (r.description ?? '').toLowerCase().includes(q)
        );
      })
    : userRepos;

  async function runCheck(targetRepo?: string) {
    const repoToCheck = (targetRepo ?? repoInput).trim();
    if (!repoToCheck) return;
    setChecking(true);
    setError(null);
    setCheckResult(null);
    try {
      const res = await fetch('/api/repos/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo: repoToCheck }),
      });
      const data = (await res.json()) as GitHubSubmitCheckResult & { error?: string };
      setCheckResult(data);
      if (data.repo?.description && !pitch) {
        setPitch(data.repo.description.slice(0, 200));
      }
      if (data.repo?.language && !languageInput) {
        setLanguageInput(data.repo.language);
      }
      if (data.repo?.language && !tagsText) {
        setTagsText(data.repo.language.toLowerCase());
      }
    } catch {
      setError('Failed to check repository on GitHub.');
    } finally {
      setChecking(false);
    }
  }

  // A repo pasted on the home page is checked as soon as the form loads.
  useEffect(() => {
    if (initialRepo) void runCheck(initialRepo);
  }, [initialRepo]);

  function toggleHelpType(ht: HelpType) {
    setHelpTypes((prev) =>
      prev.includes(ht) ? prev.filter((item) => item !== ht) : [...prev, ht]
    );
  }

  function togglePinnedIssue(num: number) {
    setPinnedIssues((prev) => {
      if (prev.includes(num)) return prev.filter((n) => n !== num);
      if (prev.length >= 3) return prev;
      return [...prev, num];
    });
  }

  // Everything standing between the form and publishing, in words the builder can act on.
  function publishProblems(): string[] {
    const problems: string[] = [];
    if (!repoInput.trim()) problems.push('Pick or paste a repository.');
    if (visibility === 'public' && checkResult && !checkResult.ok) {
      const fixes: Record<keyof GitHubSubmitCheckResult['checks'], string> = {
        existsAndPublic: 'GitHub cannot see this repository. Check the address and that it is public.',
        hasOpenSourceLicense:
          'No open-source license found. Add a LICENSE file (MIT, for example) on GitHub, then press "Check repo" again.',
        notFork: 'This repository is a fork. Only original repositories can be listed.',
        notArchived: 'This repository is archived. Unarchive it on GitHub first.',
        activeLast90Days: 'No commit in the last 90 days. Push one, then check again.',
        hasPushAccess: 'You need to own this repository or have push access to it.',
      };
      const failed = (Object.keys(fixes) as Array<keyof typeof fixes>).filter((key) => !checkResult.checks[key]);
      // A missing repository fails every check, so only say the first thing that is wrong.
      if (!checkResult.checks.existsAndPublic) problems.push(fixes.existsAndPublic);
      else problems.push(...failed.map((key) => fixes[key]));
      if (failed.length === 0) problems.push(checkResult.error ?? 'This repository did not pass the checks.');
    }
    if (!xHandle.trim()) problems.push('Add your X handle so people can reach you.');
    if (!pitch.trim()) problems.push('Add a repo description.');
    if (!stuckOn.trim()) problems.push('Say what you are stuck on.');
    if (helpTypes.length === 0) problems.push('Pick at least one kind of help.');
    return problems;
  }

  async function handlePublish(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    const problems = publishProblems();
    if (problems.length > 0) {
      setSubmitting(false);
      setError(problems.join('\n'));
      return;
    }
    setError(null);

    const tags = tagsText
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 5);

    try {
      const res = await fetch('/api/listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repo: visibility === 'private' ? repoInput : (checkResult?.repo?.fullName ?? repoInput),
          visibility,
          language: languageInput.trim() || undefined,
          githubHandle: githubHandle.trim() || undefined,
          xHandle: xHandle.trim() || undefined,
          pitch,
          stuckOn,
          helpTypes,
          tags,
          pinnedIssues: visibility === 'private' ? [] : pinnedIssues,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        status?: string;
        fullName?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? 'Could not publish listing.');
        setSubmitting(false);
        return;
      }
      setSuccess({ fullName: data.fullName ?? repoInput, status: data.status ?? 'live' });
    } catch {
      setError('Network error while publishing.');
    } finally {
      setSubmitting(false);
    }
  }

  if (success) {
    const [o, r] = success.fullName.split('/');
    return (
      <div className="card-surface p-6 space-y-4">
        <h2 className="text-lg font-bold text-[var(--accent)]">
          {success.status === 'live' ? 'Your repo is live on Projects!' : 'Submitted to the review queue'}
        </h2>
        <p className="text-sm text-[var(--muted)]">
          {success.status === 'live'
            ? 'Open issues and PRs have been synced from GitHub.'
            : 'Newer accounts or flagged listings are briefly reviewed before appearing on the Projects page.'}
        </p>
        <div className="flex gap-3">
          <a
            href={`/r/${o}/${r}`}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]"
          >
            View listing
          </a>
          <a
            href="/projects"
            className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-medium text-[var(--text)]"
          >
            Back to Projects
          </a>
        </div>
      </div>
    );
  }

  const candidateIssues = (checkResult?.items ?? []).filter((i) => i.kind === 'issue');
  const tagsPreview = tagsText
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 5);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px]">
      <form onSubmit={handlePublish} className="space-y-5">
        {/* Step 1 */}
        <section className="card-surface p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--text)]">1. Pick your repository</h2>
            <span className="text-xs text-[var(--muted)]">
              {userLogin ? `Signed in as @${userLogin}` : 'Open submission (auth off)'}
            </span>
          </div>

          {!userLogin && (
            <div>
              <label className="block text-xs font-medium text-[var(--muted)] mb-1">
                Your GitHub username (optional)
              </label>
              <input
                type="text"
                value={githubHandle}
                onChange={(e) => setGithubHandle(e.target.value)}
                placeholder="AjitGupta"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-mono-code text-sm text-[var(--text)]"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[var(--muted)] mb-1">
              Your X (Twitter) handle <span className="text-[var(--text)]">*</span>{' '}
              <span className="font-normal">(required so collaborators can reach out)</span>
            </label>
            <div className="flex items-center rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3">
              <span className="text-sm text-[var(--muted)] select-none">@</span>
              <input
                type="text"
                required
                value={xHandle}
                onChange={(e) => setXHandle(e.target.value)}
                placeholder="yourhandle"
                className="w-full bg-transparent py-2 pl-1 font-mono-code text-sm text-[var(--text)] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--muted)] mb-1.5">
              Repository visibility
            </label>
            <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--bg)] p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => {
                  setVisibility('public');
                  setError(null);
                }}
                className={`rounded-md px-3 py-1.5 transition-colors cursor-pointer ${
                  visibility === 'public'
                    ? 'bg-[var(--surface-elevated)] text-[var(--text)] border border-[var(--border)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                Public (verify via GitHub)
              </button>
              <button
                type="button"
                onClick={() => {
                  setVisibility('private');
                  setCheckResult(null);
                  setPinnedIssues([]);
                  setError(null);
                }}
                className={`rounded-md px-3 py-1.5 transition-colors cursor-pointer ${
                  visibility === 'private'
                    ? 'bg-[var(--surface-elevated)] text-[var(--text)] border border-[var(--border)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                Private (manual entry)
              </button>
            </div>
            {visibility === 'private' && (
              <p className="mt-1.5 text-xs text-[var(--muted)]">
                Private repos skip GitHub API verification. Collaborators can reach out via your X handle.
              </p>
            )}
          </div>

          <div ref={repoPickerRef} className="relative">
            <label htmlFor="repo-input" className="block text-xs font-medium text-[var(--muted)] mb-1">
              {visibility === 'public' ? (
                userRepos.length > 0 ? (
                  <>Search your GitHub repos or paste a URL / <code className="font-mono-code">owner/repo</code></>
                ) : (
                  <>Paste a GitHub repository URL or <code className="font-mono-code">owner/repo</code></>
                )
              ) : (
                <>Repository name (<code className="font-mono-code">owner/repo</code>)</>
              )}
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                {visibility === 'public' && userRepos.length > 0 && (
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" aria-hidden="true" />
                )}
                <input
                  id="repo-input"
                  type="text"
                  value={repoInput}
                  autoComplete="off"
                  role={visibility === 'public' && userRepos.length > 0 ? 'combobox' : undefined}
                  aria-expanded={visibility === 'public' && userRepos.length > 0 ? repoMenuOpen : undefined}
                  aria-controls={visibility === 'public' && userRepos.length > 0 ? 'user-repo-listbox' : undefined}
                  onFocus={() => {
                    if (visibility === 'public' && userRepos.length > 0) {
                      setIsFilteringRepos(false);
                      setRepoMenuOpen(true);
                    }
                  }}
                  onChange={(e) => {
                    setRepoInput(e.target.value);
                    if (visibility === 'public' && userRepos.length > 0) {
                      setIsFilteringRepos(true);
                      setRepoMenuOpen(true);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setRepoMenuOpen(false);
                    }
                  }}
                  placeholder={
                    visibility === 'public'
                      ? userRepos.length > 0
                        ? 'Search repos or paste owner/repo...'
                        : 'https://github.com/owner/repo'
                      : 'owner/my-private-repo'
                  }
                  className={`w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] py-2 font-mono-code text-sm text-[var(--text)] focus:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25 ${
                    visibility === 'public' && userRepos.length > 0 ? 'pl-9 pr-9' : 'px-3'
                  }`}
                />
                {visibility === 'public' && userRepos.length > 0 && (
                  <button
                    type="button"
                    aria-label={repoMenuOpen ? 'Hide repositories' : 'Show repositories'}
                    onClick={() => {
                      setIsFilteringRepos(false);
                      setRepoMenuOpen((open) => !open);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                  >
                    <ChevronDown className={`h-4 w-4 transition-transform ${repoMenuOpen ? 'rotate-180' : ''}`} />
                  </button>
                )}

                {visibility === 'public' && userRepos.length > 0 && repoMenuOpen && (
                  <div
                    id="user-repo-listbox"
                    role="listbox"
                    className="absolute left-0 right-0 top-full z-20 mt-1.5 max-h-60 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] py-1 shadow-xl"
                  >
                    {filteredUserRepos.length === 0 ? (
                      <div className="px-3 py-2.5 text-xs text-[var(--muted)]">
                        No matching repos found. Click <strong className="text-[var(--text)]">Check repo</strong> to verify manually.
                      </div>
                    ) : (
                      filteredUserRepos.map((r) => {
                        const selected = r.fullName.toLowerCase() === repoInput.trim().toLowerCase();
                        return (
                          <button
                            key={r.id}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            onClick={() => {
                              setRepoInput(r.fullName);
                              setIsFilteringRepos(false);
                              setRepoMenuOpen(false);
                              runCheck(r.fullName);
                            }}
                            className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[var(--accent-bg)] text-[var(--accent-soft)]'
                                : 'text-[var(--text)] hover:bg-[var(--surface)]'
                            }`}
                          >
                            <span className="min-w-0 flex-1 truncate font-mono-code text-xs sm:text-sm">
                              {r.fullName}
                            </span>
                            <span className="shrink-0 text-xs text-[var(--muted)]">
                              {r.language ?? 'Code'} · ★ {r.stars}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
              {visibility === 'public' && (
                <button
                  type="button"
                  onClick={() => {
                    setRepoMenuOpen(false);
                    runCheck();
                  }}
                  disabled={checking || !repoInput.trim()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--muted)]/60 cursor-pointer disabled:opacity-50"
                >
                  {checking && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{checking ? 'Checking...' : 'Check repo'}</span>
                </button>
              )}
            </div>
          </div>

          {visibility === 'private' && (
            <div>
              <label className="block text-xs font-medium text-[var(--muted)] mb-1">
                Primary language (optional)
              </label>
              <input
                type="text"
                value={languageInput}
                onChange={(e) => setLanguageInput(e.target.value)}
                placeholder="TypeScript, Rust, Python..."
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
              />
            </div>
          )}

          {visibility === 'public' && checkResult && (
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1.5 text-xs">
              {[
                { ok: checkResult.checks.existsAndPublic, label: 'Repository exists and is public' },
                { ok: checkResult.checks.hasOpenSourceLicense, label: 'Has an open-source license' },
                { ok: checkResult.checks.notFork, label: 'Not a fork' },
                { ok: checkResult.checks.notArchived, label: 'Not archived' },
                { ok: checkResult.checks.activeLast90Days, label: 'At least 1 commit in the last 90 days' },
                { ok: checkResult.checks.hasPushAccess, label: 'You are the owner or have push access' },
              ].map((c) => (
                <div key={c.label} className="flex items-center gap-2">
                  {c.ok ? (
                    <CheckCircle2 className="h-4 w-4 text-[var(--success)] shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-[var(--danger)] shrink-0" />
                  )}
                  <span className={c.ok ? 'text-[var(--text)]' : 'text-[var(--danger)]'}>
                    {c.label}
                  </span>
                </div>
              ))}
              {checkResult.error && (
                <p className="pt-1 text-[var(--danger)]">{checkResult.error}</p>
              )}
              {checkResult.notAccessibleOrPrivate && (
                <button
                  type="button"
                  onClick={() => {
                    setVisibility('private');
                    setCheckResult(null);
                    setError(null);
                  }}
                  className="mt-1 inline-block text-xs font-medium text-[var(--text)] underline underline-offset-4 cursor-pointer"
                >
                  List as private repo instead →
                </button>
              )}
            </div>
          )}
        </section>

        {/* Step 2 */}
        <section className="card-surface p-5 space-y-4">
          <h2 className="text-base font-semibold text-[var(--text)]">2. Describe where you’re stuck</h2>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label className="font-medium text-[var(--muted)]">
                Repo description <span className="font-normal">(shown on the repo page)</span>
              </label>
              <span className="font-mono-code text-[var(--muted)]">{pitch.length}/200</span>
            </div>
            <input
              type="text"
              maxLength={200}
              required
              value={pitch}
              onChange={(e) => setPitch(e.target.value)}
              placeholder="Zero-dependency PII masking proxy for local LLM logs."
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label className="font-medium text-[var(--muted)]">
                Why you need someone / what you’re stuck on <span className="font-normal">(shown on Projects)</span>
              </label>
              <span className="font-mono-code text-[var(--muted)]">{stuckOn.length}/500</span>
            </div>
            <textarea
              maxLength={500}
              rows={4}
              required
              value={stuckOn}
              onChange={(e) => setStuckOn(e.target.value)}
              placeholder="Out of Claude credits this month and stuck on the WebGL worker refactor. Looking for someone to review PR #18 or pair on issue #24."
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--muted)] mb-2">
              Help needed (pick all that apply)
            </label>
            <div className="flex flex-wrap gap-2">
              {HELP_TYPES.map((ht) => {
                const active = helpTypes.includes(ht.id);
                return (
                  <button
                    key={ht.id}
                    type="button"
                    onClick={() => toggleHelpType(ht.id)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-bg)] text-[var(--accent)]'
                        : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {ht.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--muted)] mb-1">
              Tags (up to 5, comma-separated)
            </label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="typescript, cloudflare, drizzle, cli"
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-mono-code text-xs text-[var(--text)]"
            />
          </div>
        </section>

        {/* Step 3 (public repos only) */}
        {visibility === 'public' && (
        <section className="card-surface p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--text)]">3. Pin up to 3 open issues (optional)</h2>
            <span className="text-xs text-[var(--muted)]">{pinnedIssues.length}/3 selected</span>
          </div>

          {candidateIssues.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">
              Run “Check repo” above to load open issues you can pin on your card.
            </p>
          ) : (
            <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
              {candidateIssues.map((issue) => {
                const checked = pinnedIssues.includes(issue.number);
                return (
                  <button
                    key={issue.number}
                    type="button"
                    onClick={() => togglePinnedIssue(issue.number)}
                    className={`w-full flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs cursor-pointer ${
                      checked
                        ? 'border-[var(--accent)] bg-[var(--accent-bg)]'
                        : 'border-[var(--border)] bg-[var(--bg)]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {checked ? (
                        <CheckCircle2 className="h-4 w-4 text-[var(--accent)] shrink-0" />
                      ) : (
                        <Circle className="h-4 w-4 text-[var(--muted)] shrink-0" />
                      )}
                      <span className="font-mono-code text-[var(--accent)]">#{issue.number}</span>
                      <span className="truncate text-[var(--text)]">{issue.title}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
        )}

        {error && (
          <div
            role="alert"
            ref={(el) => el?.scrollIntoView({ block: 'nearest' })}
            className="whitespace-pre-line rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-4 py-2.5 text-xs text-[var(--danger)]">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[var(--muted)]">
            By publishing, you confirm your listing follows the{' '}
            <a href="/rules" className="text-[var(--accent)] hover:underline">
              project rules
            </a>
            .
          </p>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--on-accent)] hover:opacity-90 cursor-pointer disabled:opacity-50"
          >
            {submitting ? 'Publishing...' : 'Publish repo'}
          </button>
        </div>
      </form>

      {/* Live Preview */}
      <aside className="space-y-3">
        <div className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
          Live card preview
        </div>
        <div className="border-t border-b border-[var(--border)] py-5 space-y-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="font-mono-code text-[15px] font-semibold text-[var(--text)]">
              {checkResult?.repo?.fullName || repoInput || 'owner/repo'}
            </span>
            {visibility === 'private' && (
              <span className="rounded border border-[var(--border)] px-1.5 py-0.5 text-xs font-medium text-[var(--muted)] leading-none">
                Private
              </span>
            )}
            {xHandle.trim() && (
              <span className="text-xs text-[var(--muted)]">
                @{xHandle.trim().replace(/^@/, '')}
              </span>
            )}
          </div>
          <p className="text-[14px] text-[var(--text)]/85 leading-relaxed line-clamp-2">
            {stuckOn || 'Why you need someone or what you’re stuck on appears here.'}
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs text-[var(--muted)]">
            {(checkResult?.repo?.language || languageInput.trim()) && (
              <span>{checkResult?.repo?.language || languageInput.trim()}</span>
            )}
            {tagsPreview.slice(0, 3).map((t) => (
              <span key={t} className="font-mono-code text-xs">
                {t}
              </span>
            ))}
          </div>
        </div>
        <p className="text-xs text-[var(--muted)]">
          Full repo description is shown on the repo’s detail page.
        </p>
      </aside>
    </div>
  );
}
