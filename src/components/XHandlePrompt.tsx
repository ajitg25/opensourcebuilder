import { useEffect, useState } from 'react';

const DISMISS_KEY = 'os_x_prompt_dismissed';

export default function XHandlePrompt() {
  const [visible, setVisible] = useState(false);
  const [handle, setHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(DISMISS_KEY) === '1') return;
    } catch {
      // ignore storage errors
    }
    setVisible(true);
  }, []);

  if (!visible) return null;

  function dismiss() {
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore
    }
    setVisible(false);
  }

  async function handleSave(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!handle.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ xHandle: handle.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Could not save X handle.');
        setBusy(false);
        return;
      }
      setSaved(true);
      setTimeout(() => setVisible(false), 1200);
    } catch {
      setError('Network error.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="border-b border-[var(--border)] bg-[var(--surface)]/50">
      <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs">
        {saved ? (
          <span className="text-[var(--text)]">Saved! Your X handle will appear on your listed repos for collaboration outreach.</span>
        ) : (
          <>
            <span className="text-[var(--muted)]">
              Add your <strong className="font-medium text-[var(--text)]">X account</strong> so builders can reach out to collaborate on your open-source projects.
            </span>
            <form onSubmit={handleSave} className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 h-7">
                <span className="text-[var(--muted)] select-none">@</span>
                <input
                  type="text"
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  placeholder="yourhandle"
                  aria-label="Your X handle"
                  className="w-32 bg-transparent pl-1 font-mono-code text-xs text-[var(--text)] placeholder:text-[var(--muted)]/60 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={busy || !handle.trim()}
                className="h-7 rounded-md bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--on-accent)] hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Save'}
              </button>
              <button
                type="button"
                onClick={dismiss}
                className="h-7 px-1.5 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
              >
                Later
              </button>
            </form>
            {error && <span className="w-full text-[11px] text-[var(--danger)]">{error}</span>}
          </>
        )}
      </div>
    </div>
  );
}
