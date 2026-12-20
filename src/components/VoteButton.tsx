import { Flame, MessageSquarePlus } from 'lucide-react';
import { useState } from 'react';

interface VoteButtonProps {
  listingId: number;
  initialCount: number;
  initialVoted: boolean;
  isSignedIn: boolean;
  authEnabled?: boolean;
  isOwner: boolean;
  isDemoMode?: boolean;
  layout?: 'column' | 'row';
  allowComment?: boolean;
}

export default function VoteButton({
  listingId,
  initialCount,
  initialVoted,
  isSignedIn,
  authEnabled = false,
  isOwner,
  isDemoMode = false,
  layout = 'column',
  allowComment = false,
}: VoteButtonProps) {
  const [voted, setVoted] = useState(initialVoted);
  const [count, setCount] = useState(initialCount);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [showCommentBox, setShowCommentBox] = useState(false);
  const [comment, setComment] = useState('');
  const [burst, setBurst] = useState(0);

  async function submitVote(optionalComment?: string) {
    if (isOwner) {
      setHint('Own repo');
      return;
    }
    // Sparks only when a vote is actually being added.
    if (!voted && (isDemoMode || isSignedIn || !authEnabled)) setBurst((b) => b + 1);

    if (isDemoMode) {
      setVoted((prev) => {
        const next = optionalComment ? true : !prev;
        setCount((c) => (next === prev ? c : next ? c + 1 : Math.max(0, c - 1)));
        return next;
      });
      if (optionalComment) {
        setShowCommentBox(false);
        setHint('Note saved');
      }
      return;
    }

    if (authEnabled && !isSignedIn) {
      const res = await fetch('/api/auth/sign-in/social', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'github', callbackURL: window.location.pathname }),
      }).catch(() => null);
      if (res && res.ok) {
        const data = (await res.json().catch(() => ({}))) as { url?: string };
        if (data.url) {
          window.location.href = data.url;
          return;
        }
      }
      setHint('Sign in to vote');
      return;
    }

    setBusy(true);
    setHint(null);
    const prevVoted = voted;
    const prevCount = count;
    const nextVoted = optionalComment ? true : !prevVoted;
    setVoted(nextVoted);
    if (nextVoted !== prevVoted) {
      setCount(nextVoted ? prevCount + 1 : Math.max(0, prevCount - 1));
    }

    try {
      const res = await fetch(`/api/listings/${listingId}/vote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(optionalComment ? { comment: optionalComment } : {}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        voted?: boolean;
        voteCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setVoted(prevVoted);
        setCount(prevCount);
        setHint(data.error ?? 'Could not vote');
      } else if (typeof data.voteCount === 'number') {
        setVoted(Boolean(data.voted));
        setCount(data.voteCount);
        if (optionalComment) {
          setShowCommentBox(false);
          setComment('');
          setHint('Voted + note saved');
        }
      }
    } catch {
      setVoted(prevVoted);
      setCount(prevCount);
      setHint('Network error');
    } finally {
      setBusy(false);
    }
  }

  const baseClass = voted
    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]';

  return (
    <div className="flex flex-col items-center gap-1">
      <button
        type="button"
        onClick={() => submitVote()}
        disabled={busy || isOwner}
        aria-pressed={voted}
        aria-label={
          isOwner
            ? `Cannot vote for your own repository (${count} votes)`
            : voted
              ? `Remove vote (${count} votes, Voted)`
              : `Upvote repository (${count} votes)`
        }
        title={isOwner ? 'You cannot vote for your own repo' : voted ? 'Voted (click to remove)' : 'Upvote'}
        className={`relative flex items-center justify-center rounded-2xl border transition-colors cursor-pointer disabled:cursor-not-allowed ${isOwner ? '' : 'disabled:opacity-50'} ${baseClass} ${
          layout === 'column' ? 'min-w-[56px] flex-col gap-1 px-2 py-3' : 'flex-row gap-1.5 px-3 py-2'
        }`}
      >
        <Flame className={`h-5 w-5 ${voted ? 'fill-current' : ''}`} />
        <span className="font-mono-code text-sm font-bold leading-none tabular-nums">{count}</span>
        {burst > 0 && voted && (
          <span key={burst} aria-hidden="true">
            {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
              <span key={angle} className="spark" style={{ '--a': `${angle}deg` } as React.CSSProperties} />
            ))}
          </span>
        )}
      </button>

      {allowComment && !isOwner && (
        <button
          type="button"
          onClick={() => setShowCommentBox((v) => !v)}
          className="inline-flex items-center gap-1 text-xs text-[var(--muted)] hover:text-[var(--accent)] cursor-pointer"
        >
          <MessageSquarePlus className="h-3 w-3" />
          <span>{voted ? 'Add/edit note' : '+ Note'}</span>
        </button>
      )}

      {showCommentBox && (
        <div className="mt-1 w-56 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 space-y-1.5 z-10">
          <textarea
            rows={2}
            maxLength={280}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="One short comment with your upvote (max 280 chars)..."
            className="w-full rounded border border-[var(--border)] bg-[var(--bg)] p-1.5 text-xs text-[var(--text)]"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCommentBox(false)}
              className="text-xs text-[var(--muted)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || !comment.trim()}
              onClick={() => submitVote(comment.trim())}
              className="rounded bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold text-[var(--on-accent)] cursor-pointer disabled:opacity-50"
            >
              Upvote &amp; post
            </button>
          </div>
        </div>
      )}

      {hint && <span className="text-xs text-[var(--warning)]">{hint}</span>}
    </div>
  );
}
