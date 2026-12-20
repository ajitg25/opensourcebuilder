import { LogOut } from 'lucide-react';
import { useState } from 'react';

interface AuthSignOutButtonProps {
  compact?: boolean;
}

export default function AuthSignOutButton({ compact = true }: AuthSignOutButtonProps) {
  const [loading, setLoading] = useState(false);

  async function handleSignOut() {
    setLoading(true);
    try {
      await fetch('/api/auth/sign-out', { method: 'POST' });
    } finally {
      window.location.href = '/';
    }
  }

  return (
    <button
      type="button"
      onClick={handleSignOut}
      disabled={loading}
      title="Sign out"
      aria-label="Sign out"
      className={`inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] font-medium text-[var(--muted)] hover:border-[var(--accent-border)] hover:text-[var(--text)] transition-colors cursor-pointer disabled:opacity-60 ${
        compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-1.5 text-sm'
      }`}
    >
      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
      <span className={compact ? 'hidden sm:inline' : ''}>
        {loading ? 'Signing out...' : 'Sign out'}
      </span>
    </button>
  );
}
