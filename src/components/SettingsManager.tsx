import { useState } from 'react';

interface ManagedListing {
  id: number;
  fullName: string;
  pitch: string;
  stuckOn: string;
  stuckOnUpdatedAt: string;
  status: string;
  voteCount: number;
}

export default function SettingsManager({
  initialListings,
  login,
}: {
  initialListings: ManagedListing[];
  login: string;
}) {
  const [listings, setListings] = useState(initialListings);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [stuckDraft, setStuckDraft] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function handleSaveStuck(id: number) {
    setBusyId(id);
    setMessage(null);
    const res = await fetch(`/api/listings/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stuckOn: stuckDraft }),
    });
    if (res.ok) {
      setListings((prev) =>
        prev.map((l) =>
          l.id === id ? { ...l, stuckOn: stuckDraft, stuckOnUpdatedAt: new Date().toISOString() } : l
        )
      );
      setEditingId(null);
      setMessage('Updated stuck-on note.');
    }
    setBusyId(null);
  }

  async function handleToggleHide(item: ManagedListing) {
    const nextStatus = item.status === 'hidden' ? 'live' : 'hidden';
    setBusyId(item.id);
    const res = await fetch(`/api/listings/${item.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      setListings((prev) => prev.map((l) => (l.id === item.id ? { ...l, status: nextStatus } : l)));
    }
    setBusyId(null);
  }

  async function handleRemove(id: number) {
    if (!confirm('Remove this listing? Removed repos cannot be re-listed for 30 days.')) return;
    setBusyId(id);
    const res = await fetch(`/api/listings/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setListings((prev) => prev.filter((l) => l.id !== id));
    }
    setBusyId(null);
  }

  async function handleSignOut() {
    await fetch('/api/auth/sign-out', { method: 'POST' });
    window.location.href = '/';
  }

  async function handleDeleteAccount() {
    if (!confirm('Permanently delete your account, listings, and votes?')) return;
    const res = await fetch('/api/me', { method: 'DELETE' });
    if (res.ok) {
      window.location.href = '/';
    }
  }

  return (
    <div className="space-y-6">
      {message && (
        <div className="rounded-lg border border-[var(--accent-border)] bg-[var(--accent-bg)] px-3 py-2 text-xs text-[var(--accent)]">
          {message}
        </div>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
            Your listed repos ({listings.length}/3)
          </h2>
          <a href={`/u/${login}`} className="text-xs text-[var(--accent)] hover:underline">
            View public profile →
          </a>
        </div>

        {listings.length === 0 ? (
          <div className="card-surface p-6 text-sm text-[var(--muted)]">
            You haven’t listed any repositories yet.{' '}
            <a href="/submit" className="text-[var(--accent)] hover:underline">
              Add your repo
            </a>
            .
          </div>
        ) : (
          <div className="space-y-3">
            {listings.map((item) => (
              <div key={item.id} className="card-surface p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono-code text-sm font-semibold text-[var(--text)]">
                      {item.fullName}
                    </span>
                    <span className="ml-2 rounded border border-[var(--border)] px-1.5 py-0.5 text-[11px] text-[var(--muted)]">
                      {item.status}
                    </span>
                    <span className="ml-2 text-xs text-[var(--muted)]">{item.voteCount} votes</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(editingId === item.id ? null : item.id);
                        setStuckDraft(item.stuckOn);
                      }}
                      className="rounded border border-[var(--border)] px-2.5 py-1 text-[var(--text)] hover:border-[var(--accent-border)] cursor-pointer"
                    >
                      Edit stuck-on
                    </button>
                    {(item.status === 'live' || item.status === 'hidden') && (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleToggleHide(item)}
                        className="rounded border border-[var(--border)] px-2.5 py-1 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                      >
                        {item.status === 'hidden' ? 'Unhide' : 'Hide'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleRemove(item.id)}
                      className="rounded border border-[var(--danger)]/40 px-2.5 py-1 text-[var(--danger)] hover:bg-[var(--danger-bg)] cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>

                {editingId === item.id ? (
                  <div className="space-y-2">
                    <textarea
                      maxLength={500}
                      rows={3}
                      value={stuckDraft}
                      onChange={(e) => setStuckDraft(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-sm text-[var(--text)]"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="text-xs text-[var(--muted)] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleSaveStuck(item.id)}
                        className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[#0B0F14] cursor-pointer"
                      >
                        Save note
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--muted)]">{item.stuckOn}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card-surface p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text)]">Account &amp; session</h2>
          <p className="text-xs text-[var(--muted)]">
            Sign out of this browser or delete your account and all votes permanently.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleSignOut}
            className="rounded-lg border border-[var(--border)] px-3.5 py-1.5 text-xs font-medium text-[var(--text)] cursor-pointer"
          >
            Sign out
          </button>
          <button
            type="button"
            onClick={handleDeleteAccount}
            className="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3.5 py-1.5 text-xs font-medium text-[var(--danger)] cursor-pointer"
          >
            Delete account
          </button>
        </div>
      </section>
    </div>
  );
}
