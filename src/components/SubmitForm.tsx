import { CheckCircle2, Circle, AlertCircle, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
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
  authEnabled = false,
}: {
  userLogin: string | null;
  authEnabled?: boolean;
}) {
  const [userRepos, setUserRepos] = useState<UserRepoOption[]>([]);
  const [repoInput, setRepoInput] = useState('');
  const [githubHandle, setGithubHandle] = useState(userLogin ?? '');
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
        setPitch(data.repo.description.slice(0, 100));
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

  async function handlePublish(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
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
          repo: checkResult?.repo?.fullName ?? repoInput,
          githubHandle: githubHandle.trim() || undefined,
          pitch,
          stuckOn,
          helpTypes,
          tags,
          pinnedIssues,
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
          {success.status === 'live' ? 'Your repo is live on the board!' : 'Submitted to the review queue'}
        </h2>
        <p className="text-sm text-[var(--muted)]">
          {success.status === 'live'
            ? 'Open issues and PRs have been synced from GitHub.'
            : 'Newer accounts or flagged listings are briefly reviewed before appearing on the main board.'}
        </p>
        <div className="flex gap-3">
          <a
            href={`/r/${o}/${r}`}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[#0B0F14]"
          >
            View listing
          </a>
          <a
            href="/"
            className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-medium text-[var(--text)]"
          >
            Back to Board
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

          {userRepos.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-[var(--muted)] mb-1">
                Quick pick from your public GitHub repos
              </label>
              <select
                value={repoInput}
                onChange={(e) => {
                  setRepoInput(e.target.value);
                  if (e.target.value) runCheck(e.target.value);
                }}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
              >
                <option value="">Select a repository...</option>
                {userRepos.map((r) => (
                  <option key={r.id} value={r.fullName}>
                    {r.fullName} ({r.language ?? 'Code'} · ★ {r.stars})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[var(--muted)] mb-1">
              Or paste a GitHub repository URL or <code className="font-mono-code">owner/repo</code>
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={repoInput}
                onChange={(e) => setRepoInput(e.target.value)}
                placeholder="https://github.com/owner/repo"
                className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-mono-code text-sm text-[var(--text)]"
              />
              <button
                type="button"
                onClick={() => runCheck()}
                disabled={checking || !repoInput.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent-border)] cursor-pointer disabled:opacity-50"
              >
                {checking && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{checking ? 'Checking...' : 'Check repo'}</span>
              </button>
            </div>
          </div>

          {checkResult && (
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
                    <CheckCircle2 className="h-4 w-4 text-[var(--accent)] shrink-0" />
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
            </div>
          )}
        </section>

        {/* Step 2 */}
        <section className="card-surface p-5 space-y-4">
          <h2 className="text-base font-semibold text-[var(--text)]">2. Describe where you’re stuck</h2>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label className="font-medium text-[var(--muted)]">One-line pitch</label>
              <span className="font-mono-code text-[var(--muted)]">{pitch.length}/100</span>
            </div>
            <input
              type="text"
              maxLength={100}
              required
              value={pitch}
              onChange={(e) => setPitch(e.target.value)}
              placeholder="Zero-dependency PII masking proxy for local LLM logs."
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label className="font-medium text-[var(--muted)]">What I’m stuck on (plain text)</label>
              <span className="font-mono-code text-[var(--muted)]">{stuckOn.length}/500</span>
            </div>
            <textarea
              maxLength={500}
              rows={4}
              required
              value={stuckOn}
              onChange={(e) => setStuckOn(e.target.value)}
              placeholder="Out of Claude credits this month and stuck on the WebGL worker refactor. Looking for feedback on PR #18 or help with issue #24."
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

        {/* Step 3 */}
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

        {error && (
          <div className="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-4 py-2.5 text-xs text-[var(--danger)]">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[var(--muted)]">
            By publishing, you confirm your listing follows the{' '}
            <a href="/rules" className="text-[var(--accent)] hover:underline">
              board rules
            </a>
            .
          </p>
          <button
            type="submit"
            disabled={submitting || (checkResult !== null && !checkResult.ok)}
            className="rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[#0B0F14] hover:opacity-90 cursor-pointer disabled:opacity-50"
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
        <div className="card-surface p-4 space-y-2.5">
          <div className="font-mono-code text-sm font-semibold text-[var(--text)]">
            {checkResult?.repo?.fullName || repoInput || 'owner/repo'}
          </div>
          <p className="text-sm text-[var(--text)]/90">
            {pitch || 'Your one-line pitch will appear here.'}
          </p>
          <div className="stuck-box p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--accent)]">
              Stuck on
            </div>
            <p className="mt-1 text-xs text-[var(--text)]/90">
              {stuckOn || 'Share exactly where you need a hand, code review, or AI credits.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {helpTypes.map((ht) => (
              <span
                key={ht}
                className="rounded-md border border-[var(--accent-border)] bg-[var(--accent-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]"
              >
                {ht}
              </span>
            ))}
            {tagsPreview.map((t) => (
              <span
                key={t}
                className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 font-mono-code text-[11px] text-[var(--muted)]"
              >
                #{t}
              </span>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
