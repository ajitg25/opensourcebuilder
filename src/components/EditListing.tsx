import { useRef, useState } from 'react';
import type { HelpType } from '@/db/schema';

const HELP_TYPES: HelpType[] = ['code', 'ai-credits', 'design', 'testing', 'docs', 'feedback', 'infra'];

interface EditListingProps {
  listingId: number;
  pitch: string;
  stuckOn: string;
  helpTypes: HelpType[];
  tags: string[];
  xHandle: string | null;
}

export default function EditListing(props: EditListingProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pitch, setPitch] = useState(props.pitch);
  const [stuckOn, setStuckOn] = useState(props.stuckOn);
  const [helpTypes, setHelpTypes] = useState(props.helpTypes);
  const [tags, setTags] = useState(props.tags.join(', '));
  const [xHandle, setXHandle] = useState(props.xHandle ?? '');
  const [saving, setSaving] = useState(false);
  const confirmDialog = useRef<HTMLDialogElement>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function open() {
    // Start from what is published, not from an abandoned draft.
    setPitch(props.pitch);
    setStuckOn(props.stuckOn);
    setHelpTypes(props.helpTypes);
    setTags(props.tags.join(', '));
    setXHandle(props.xHandle ?? '');
    setError(null);
    dialog.current?.showModal();
  }

  async function save(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/listings/${props.listingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pitch,
          // Only send the note when it changed, so "updated" stays honest.
          stuckOn: stuckOn === props.stuckOn ? undefined : stuckOn,
          helpTypes,
          tags: tags.split(','),
          xHandle: xHandle.trim() || undefined,
        }),
      });
      if (res.ok) {
        window.location.reload();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error ?? 'Could not save.');
    } catch {
      setError('Network error.');
    }
    setSaving(false);
  }

  async function remove() {
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/listings/${props.listingId}`, { method: 'DELETE' });
      if (res.ok) {
        // The repo page no longer exists once deleted, so always land on the list.
        window.location.href = '/projects';
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setDeleteError(data.error ?? 'Could not delete.');
    } catch {
      setDeleteError('Network error.');
    }
    setDeleting(false);
  }

  const field = 'mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-sm text-[var(--text)]';
  const label = 'block text-xs font-medium text-[var(--muted)]';

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="cursor-pointer rounded-full border border-[var(--border)] px-4 py-2 text-xs font-bold text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
      >
        Edit card
      </button>
      <button
        type="button"
        onClick={() => {
          setDeleteError(null);
          confirmDialog.current?.showModal();
        }}
        className="cursor-pointer rounded-full border border-[var(--border)] px-4 py-2 text-xs font-bold text-[var(--danger)] hover:border-[var(--danger)]"
      >
        Delete
      </button>
      <dialog
        ref={confirmDialog}
        aria-label="Delete your card"
        className="m-auto w-[min(440px,calc(100vw-2rem))] rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-left text-[var(--text)] backdrop:bg-black/70"
      >
        <h2 className="text-2xl font-bold">Delete this card?</h2>
        <p className="mt-2 text-sm text-[var(--muted)]">
          It disappears from Projects. Your GitHub repository is not touched. You cannot list this repo again for 30 days.
        </p>
        {deleteError && <p role="alert" className="mt-3 text-sm text-[var(--danger)]">{deleteError}</p>}
        <div className="mt-5 flex justify-end gap-3">
          <button type="button" onClick={() => confirmDialog.current?.close()} className="cursor-pointer px-4 py-2 text-sm text-[var(--muted)]">
            Keep it
          </button>
          <button
            type="button"
            onClick={remove}
            disabled={deleting}
            className="cursor-pointer rounded-full border border-[var(--danger)] bg-[var(--danger-bg)] px-6 py-2 text-sm font-bold text-[var(--danger)] disabled:opacity-50"
          >
            {deleting ? 'Deleting...' : 'Delete card'}
          </button>
        </div>
      </dialog>
      <dialog
        ref={dialog}
        aria-label="Edit your card"
        className="m-auto w-[min(560px,calc(100vw-2rem))] rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-[var(--text)] backdrop:bg-black/70"
      >
        <form onSubmit={save} className="space-y-4 text-left">
          <h2 className="text-2xl font-bold">Edit your card</h2>
          <label className={label}>
            What you are stuck on
            <textarea required maxLength={500} rows={4} value={stuckOn} onChange={(e) => setStuckOn(e.target.value)} className={field} />
          </label>
          <label className={label}>
            Repo description
            <input required maxLength={200} value={pitch} onChange={(e) => setPitch(e.target.value)} className={field} />
          </label>
          <fieldset>
            <legend className={label}>Help you need</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {HELP_TYPES.map((type) => {
                const on = helpTypes.includes(type);
                return (
                  <button
                    key={type}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setHelpTypes(on ? helpTypes.filter((t) => t !== type) : [...helpTypes, type])}
                    className={`cursor-pointer rounded-full border px-4 py-2 text-xs font-bold ${
                      on ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]' : 'border-[var(--border)]'
                    }`}
                  >
                    {type}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <label className={label}>
            Tags (up to 5, separated by commas)
            <input value={tags} onChange={(e) => setTags(e.target.value)} className={field} />
          </label>
          <label className={label}>
            X handle (changes it on all your cards)
            <input value={xHandle} onChange={(e) => setXHandle(e.target.value)} className={field} />
          </label>
          {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => dialog.current?.close()} className="cursor-pointer px-4 py-2 text-sm text-[var(--muted)]">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-flare cursor-pointer px-6 py-2 text-sm disabled:opacity-50">
              {saving ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
