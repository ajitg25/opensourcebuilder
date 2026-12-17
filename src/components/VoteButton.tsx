import { ChevronUp, MessageSquarePlus } from 'lucide-react';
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

  async function submitVote(optionalComment?: string) {
    if (isOwner) {
      setHint('Own repo');
      return;
    }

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
    ? 'border-[var(--accent)] bg-[var(--accent-bg)] text-[var(--accent)]'
    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--accent-border)]';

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
        className={`flex items-center justify-center rounded-lg border transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${baseClass} ${
          layout === 'column' ? 'min-w-[54px] flex-col px-2.5 py-2' : 'flex-row gap-2 px-3.5 py-2'
        }`}
      >
        <ChevronUp className={`h-4 w-4 ${voted ? 'stroke-[2.5]' : ''}`} />
        <span className="font-mono-code text-sm font-semibold leading-none">{count}</span>
        <span className="text-[10px] font-medium leading-none opacity-85">
          {isOwner ? 'Owner' : voted ? 'Voted' : 'Vote'}
        </span>
      </button>

      {allowComment && !isOwner && (
        <button
          type="button"
          onClick={() => setShowCommentBox((v) => !v)}
          className="inline-flex items-center gap-1 text-[10px] text-[var(--muted)] hover:text-[var(--accent)] cursor-pointer"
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
              className="text-[11px] text-[var(--muted)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || !comment.trim()}
              onClick={() => submitVote(comment.trim())}
              className="rounded bg-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-[#0B0F14] cursor-pointer disabled:opacity-50"
            >
              Upvote &amp; post
            </button>
          </div>
        </div>
      )}

      {hint && <span className="text-[10px] text-[var(--warning)]">{hint}</span>}
    </div>
  );
}
