import { useState } from 'react';
import AuthSignInButton from './AuthSignInButton';

export default function SuggestProgramForm({
  isSignedIn,
  authEnabled = false,
}: {
  isSignedIn: boolean;
  authEnabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function handleSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/programs/suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, url, note }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setMsg(data.error ?? 'Could not submit suggestion.');
      } else {
        setMsg('Suggested! It is now in the review queue.');
        setName('');
        setUrl('');
        setNote('');
        setOpen(false);
      }
    } catch {
      setMsg('Network error.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card-surface p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text)]">Know an active OSS sponsorship or ambassador program?</h2>
          <p className="text-xs text-[var(--muted)]">
            Suggest the official page. We verify every listing manually before publishing.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="shrink-0 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--accent)] hover:opacity-90 cursor-pointer"
        >
          {open ? 'Close form' : '+ Suggest a program'}
        </button>
      </div>

      {msg && <p className="mt-3 text-xs text-[var(--accent)]">{msg}</p>}

      {open && (
        <div className="mt-4 border-t border-[var(--border)] pt-4">
          {authEnabled && !isSignedIn ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[var(--muted)]">Sign in with GitHub to suggest a program.</p>
              <AuthSignInButton callbackURL={typeof window !== 'undefined' ? window.location.pathname : '/sponsors'} compact={true} />
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Program name (e.g., Supabase OSS Grants)"
                className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)]"
              />
              <input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://official-program-page.example"
                className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-mono-code text-xs text-[var(--text)]"
              />
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional note: what you get, eligibility, or your experience applying"
                className="sm:col-span-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)]"
              />
              <div className="sm:col-span-2 flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[var(--accent)] px-4 py-1.5 text-xs font-semibold text-[var(--on-accent)] cursor-pointer disabled:opacity-50"
                >
                  {busy ? 'Submitting...' : 'Submit suggestion'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
