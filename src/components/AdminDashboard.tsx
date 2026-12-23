import { useState } from 'react';
import type { ProgramAudience, ProgramKind, ProgramStatus } from '@/db/schema';
import type { ProgramItem } from '@/lib/data';

interface PendingListing {
  id: number;
  fullName: string;
  pitch: string;
  stuckOn: string;
  ownerLogin: string;
  trusted: boolean;
  createdAt: string;
}

interface SuggestionItem {
  id: number;
  name: string;
  url: string;
  note: string;
  createdAt: string;
}

interface ReportItem {
  id: number;
  targetType: string;
  targetId: string;
  reason: string;
  createdAt: string;
}

interface AdminDashboardProps {
  pendingListings: PendingListing[];
  suggestions: SuggestionItem[];
  reports: ReportItem[];
  programs: ProgramItem[];
  health: {
    totalListings: number;
    lastRefreshAt: string | null;
    failedRefreshes: number;
  };
}

const PEOPLE_KINDS: ProgramKind[] = ['ambassador', 'creator'];

function audienceForKind(kind: ProgramKind): ProgramAudience[] {
  return PEOPLE_KINDS.includes(kind) ? ['individuals'] : ['projects'];
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export default function AdminDashboard({
  pendingListings: initPending,
  suggestions: initSuggestions,
  reports: initReports,
  programs: initPrograms,
  health,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<'queue' | 'reports' | 'programs' | 'health'>('queue');
  const [pending, setPending] = useState(initPending);
  const [suggestions, setSuggestions] = useState(initSuggestions);
  const [reports, setReports] = useState(initReports);
  const [programs, setPrograms] = useState(initPrograms);

  const [newProg, setNewProg] = useState({
    slug: '',
    name: '',
    company: '',
    kind: 'sponsorship' as ProgramKind,
    audience: ['projects'] as ProgramAudience[],
    benefits: '',
    eligibility: '',
    howToApply: '',
    applyUrl: '',
    sourceUrl: '',
    deadline: '',
    status: 'open' as ProgramStatus,
    notes: '',
  });
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [fromSuggestion, setFromSuggestion] = useState<SuggestionItem | null>(null);

  async function decideListing(id: number, decision: 'approve' | 'reject') {
    const res = await fetch(`/api/admin/listings/${id}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision }),
    });
    if (res.ok) setPending((p) => p.filter((x) => x.id !== id));
  }

  // A suggestion only has a name, URL and note, so the admin fills in the rest before it is published.
  function startProgramFromSuggestion(s: SuggestionItem) {
    const kind: ProgramKind = /ambassador/i.test(`${s.name} ${s.url} ${s.note}`) ? 'ambassador' : 'sponsorship';
    setNewProg({
      slug: slugify(s.name),
      name: s.name,
      company: '',
      kind,
      audience: audienceForKind(kind),
      benefits: '',
      eligibility: '',
      howToApply: '',
      applyUrl: s.url,
      sourceUrl: s.url,
      deadline: '',
      status: 'open',
      notes: '',
    });
    setFromSuggestion(s);
    setSaveMsg(null);
    setTab('programs');
  }

  async function rejectSuggestion(id: number) {
    const res = await fetch(`/api/admin/suggestions/${id}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'rejected' }),
    });
    if (res.ok) {
      setSuggestions((p) => p.filter((x) => x.id !== id));
      setFromSuggestion((s) => (s?.id === id ? null : s));
    }
  }

  async function decideReport(id: number, decision: 'actioned' | 'dismissed') {
    const res = await fetch(`/api/admin/reports/${id}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision }),
    });
    if (res.ok) setReports((p) => p.filter((x) => x.id !== id));
  }

  async function markChecked(id: number) {
    const res = await fetch(`/api/admin/programs/${id}/checked`, { method: 'POST' });
    if (res.ok) {
      setPrograms((prev) =>
        prev.map((p) =>
          p.id === id ? { ...p, lastCheckedAt: new Date().toISOString(), needsRecheck: false } : p
        )
      );
    }
  }

  async function handleSaveProgram(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaveMsg(null);
    const res = await fetch('/api/admin/programs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...newProg,
        deadline: newProg.deadline || null,
        suggestionId: fromSuggestion?.id,
      }),
    });
    if (res.ok) {
      setSaveMsg('Saved program!');
      window.location.reload();
    } else {
      setSaveMsg('Failed to save program.');
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-[200px_1fr]">
      <nav className="flex md:flex-col gap-1 text-xs font-medium">
        {[
          { id: 'queue', label: `Queue (${pending.length + suggestions.length})` },
          { id: 'reports', label: `Reports (${reports.length})` },
          { id: 'programs', label: `Programs (${programs.length})` },
          { id: 'health', label: 'Health' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`rounded-lg px-3 py-2 text-left cursor-pointer ${
              tab === t.id
                ? 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text)]'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <div className="space-y-6">
        {tab === 'queue' && (
          <>
            <section className="card-surface p-4 space-y-3">
              <h2 className="text-sm font-semibold">Pending repo listings ({pending.length})</h2>
              {pending.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">Queue is clear.</p>
              ) : (
                <div className="space-y-3">
                  {pending.map((item) => (
                    <div key={item.id} className="rounded border border-[var(--border)] bg-[var(--bg)] p-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="font-mono-code text-xs font-semibold">{item.fullName}</div>
                        <div className="text-xs text-[var(--muted)]">by @{item.ownerLogin} · {item.pitch}</div>
                        <div className="mt-1 text-xs text-[var(--text)]/80">{item.stuckOn}</div>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => decideListing(item.id, 'approve')}
                          className="rounded bg-[var(--accent)] px-3 py-1 text-xs font-semibold text-[var(--on-accent)] cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => decideListing(item.id, 'reject')}
                          className="rounded border border-[var(--danger)]/40 px-3 py-1 text-xs text-[var(--danger)] cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="card-surface p-4 space-y-3">
              <h2 className="text-sm font-semibold">Suggested programs ({suggestions.length})</h2>
              {suggestions.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">No pending program suggestions.</p>
              ) : (
                <div className="space-y-2">
                  {suggestions.map((s) => (
                    <div key={s.id} className="rounded border border-[var(--border)] bg-[var(--bg)] p-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold">{s.name}</div>
                        <a href={s.url} target="_blank" rel="noopener noreferrer" className="font-mono-code text-xs text-[var(--accent)]">
                          {s.url}
                        </a>
                        {s.note && <p className="text-xs text-[var(--muted)]">{s.note}</p>}
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => startProgramFromSuggestion(s)}
                          className="rounded bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold text-[var(--on-accent)] cursor-pointer"
                        >
                          Accept & add details
                        </button>
                        <button
                          type="button"
                          onClick={() => rejectSuggestion(s.id)}
                          className="rounded border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--muted)] cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {tab === 'reports' && (
          <section className="card-surface p-4 space-y-3">
            <h2 className="text-sm font-semibold">Open reports ({reports.length})</h2>
            {reports.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">No open reports.</p>
            ) : (
              <div className="space-y-2">
                {reports.map((r) => (
                  <div key={r.id} className="rounded border border-[var(--border)] bg-[var(--bg)] p-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-mono-code text-[var(--warning)]">{r.targetType}:{r.targetId}</span>
                      <p className="text-[var(--text)] mt-0.5">{r.reason}</p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => decideReport(r.id, 'actioned')}
                        className="rounded bg-[var(--accent)] px-2.5 py-1 font-semibold text-[var(--on-accent)] cursor-pointer"
                      >
                        Actioned
                      </button>
                      <button
                        type="button"
                        onClick={() => decideReport(r.id, 'dismissed')}
                        className="rounded border border-[var(--border)] px-2.5 py-1 text-[var(--muted)] cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === 'programs' && (
          <div className="space-y-5">
            <form onSubmit={handleSaveProgram} className="card-surface p-4 space-y-3 text-xs">
              <h2 className="text-sm font-semibold">Add or update a program</h2>
              {fromSuggestion && (
                <p className="flex flex-wrap items-center gap-2 text-[var(--muted)]">
                  <span>
                    From suggestion “{fromSuggestion.name}”{fromSuggestion.note && `: ${fromSuggestion.note}`}. It leaves the queue when you save.
                  </span>
                  <button type="button" onClick={() => setFromSuggestion(null)} className="underline cursor-pointer">
                    Unlink suggestion
                  </button>
                </p>
              )}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <input required placeholder="Slug (e.g. neon-open-source)" value={newProg.slug} onChange={(e) => setNewProg({ ...newProg, slug: e.target.value })} className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 font-mono-code" />
                <input required placeholder="Program name" value={newProg.name} onChange={(e) => setNewProg({ ...newProg, name: e.target.value })} className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5" />
                <input required placeholder="Company / Foundation" value={newProg.company} onChange={(e) => setNewProg({ ...newProg, company: e.target.value })} className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5" />
                <select value={newProg.kind} onChange={(e) => {
                  const kind = e.target.value as ProgramKind;
                  setNewProg({ ...newProg, kind, audience: audienceForKind(kind) });
                }} className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5">
                  <option value="sponsorship">sponsorship</option>
                  <option value="grant">grant</option>
                  <option value="credits">credits</option>
                  <option value="license">license</option>
                  <option value="ambassador">ambassador</option>
                  <option value="creator">creator</option>
                </select>
                <input required type="url" placeholder="Apply URL" value={newProg.applyUrl} onChange={(e) => setNewProg({ ...newProg, applyUrl: e.target.value })} className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 font-mono-code" />
                <input type="date" value={newProg.deadline} onChange={(e) => setNewProg({ ...newProg, deadline: e.target.value })} className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5" />
              </div>
              <input required placeholder="What you get (benefits)" value={newProg.benefits} onChange={(e) => setNewProg({ ...newProg, benefits: e.target.value })} className="w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5" />
              <input required placeholder="Eligibility" value={newProg.eligibility} onChange={(e) => setNewProg({ ...newProg, eligibility: e.target.value })} className="w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5" />
              <input required placeholder="How to apply" value={newProg.howToApply} onChange={(e) => setNewProg({ ...newProg, howToApply: e.target.value })} className="w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5" />
              <div className="flex items-center justify-between">
                <span className="text-[var(--accent)]">{saveMsg}</span>
                <button type="submit" className="rounded-lg bg-[var(--accent)] px-4 py-1.5 font-semibold text-[var(--on-accent)] cursor-pointer">
                  Save program
                </button>
              </div>
            </form>

            <div className="card-surface p-4 space-y-2">
              <h2 className="text-sm font-semibold">Programs re-check list</h2>
              {programs.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] py-2 last:border-0 text-xs">
                  <div>
                    <span className="font-medium text-[var(--text)]">{p.name}</span>
                    {p.needsRecheck && (
                      <span className="ml-2 rounded bg-[var(--warning-bg)] px-1.5 py-0.5 text-xs text-[var(--warning)]">
                        Needs re-check
                      </span>
                    )}
                    <div className="text-xs text-[var(--muted)]">
                      Checked {new Date(p.lastCheckedAt).toLocaleDateString()} · {p.status}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => markChecked(p.id)}
                    className="rounded border border-[var(--border)] px-2.5 py-1 hover:border-[var(--accent-border)] cursor-pointer"
                  >
                    Mark checked today
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'health' && (
          <section className="card-surface p-5 space-y-3 text-xs">
            <h2 className="text-sm font-semibold">Refresh &amp; system health</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded border border-[var(--border)] bg-[var(--bg)] p-3">
                <div className="text-[var(--muted)]">Tracked snapshots</div>
                <div className="mt-1 font-mono-code text-lg font-bold">{health.totalListings}</div>
              </div>
              <div className="rounded border border-[var(--border)] bg-[var(--bg)] p-3">
                <div className="text-[var(--muted)]">Last GitHub refresh</div>
                <div className="mt-1 font-mono-code text-sm">
                  {health.lastRefreshAt ? new Date(health.lastRefreshAt).toLocaleString() : 'Never'}
                </div>
              </div>
              <div className="rounded border border-[var(--border)] bg-[var(--bg)] p-3">
                <div className="text-[var(--muted)]">Failed refreshes</div>
                <div className="mt-1 font-mono-code text-lg font-bold">{health.failedRefreshes}</div>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
