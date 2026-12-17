import { Flag } from 'lucide-react';
import { useState } from 'react';

interface ReportButtonProps {
  targetType: 'listing' | 'program';
  targetId: string;
  label?: string;
  isSignedIn: boolean;
  authEnabled?: boolean;
  isOutdatedMode?: boolean;
}

export default function ReportButton({
  targetType,
  targetId,
  label = 'Report',
  isSignedIn,
  authEnabled = false,
  isOutdatedMode = false,
}: ReportButtonProps) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState<'idle' | 'saving' | 'done' | 'error'>('idle');
  const [msg, setMsg] = useState<string | null>(null);

  async function handleOutdated() {
    setStatus('saving');
    try {
      const res = await fetch(`/api/programs/${targetId}/outdated`, { method: 'POST' });
      if (res.ok) {
        setStatus('done');
        setMsg('Marked for re-check. Thank you!');
      } else {
        setStatus('error');
        setMsg('Could not submit right now.');
      }
    } catch {
      setStatus('error');
      setMsg('Network error.');
    }
  }

  async function handleSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!reason.trim()) return;
    setStatus('saving');
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType, targetId, reason: reason.trim() }),
      });
      if (res.ok) {
        setStatus('done');
        setMsg('Report submitted for review.');
        setOpen(false);
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setStatus('error');
        setMsg(data.error ?? 'Could not submit report.');
      }
    } catch {
      setStatus('error');
      setMsg('Network error.');
    }
  }

  if (isOutdatedMode) {
    return (
      <div className="inline-flex items-center gap-2">
        <button
          type="button"
          onClick={handleOutdated}
          disabled={status === 'saving' || status === 'done'}
          className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] hover:text-[var(--danger)] cursor-pointer disabled:opacity-60"
        >
          <Flag className="h-3.5 w-3.5" />
          <span>{status === 'done' ? 'Flagged for re-check' : label}</span>
        </button>
        {msg && <span className="text-xs text-[var(--accent)]">{msg}</span>}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] hover:text-[var(--danger)] cursor-pointer"
      >
        <Flag className="h-3.5 w-3.5" />
        <span>{label}</span>
      </button>

      {open && (
        <form onSubmit={handleSubmit} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2">
          {authEnabled && !isSignedIn ? (
            <p className="text-xs text-[var(--muted)]">Sign in with GitHub to submit a report.</p>
          ) : (
            <>
              <label className="block text-xs font-medium text-[var(--text)]">
                Why are you reporting this?
              </label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
                className="w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-xs text-[var(--text)]"
              >
                <option value="">Select reason...</option>
                <option value="Not open source / missing license">Not open source / missing license</option>
                <option value="Spam or self-promotion ad">Spam or self-promotion ad</option>
                <option value="Abandoned or archived">Abandoned or archived</option>
                <option value="Wrong or misleading information">Wrong or misleading information</option>
                <option value="Harmful or abusive content">Harmful or abusive content</option>
              </select>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="text-xs text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={status === 'saving' || !reason}
                  className="rounded bg-[var(--danger)] px-2.5 py-1 text-xs font-medium text-white cursor-pointer disabled:opacity-50"
                >
                  {status === 'saving' ? 'Sending...' : 'Submit report'}
                </button>
              </div>
            </>
          )}
        </form>
      )}
      {msg && (
        <p className={`text-xs ${status === 'error' ? 'text-[var(--danger)]' : 'text-[var(--accent)]'}`}>
          {msg}
        </p>
      )}
    </div>
  );
}
