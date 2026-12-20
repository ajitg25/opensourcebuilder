export interface TrustProfileInput {
  ghCreatedAt: Date | string | null | undefined;
  publicRepos: number;
  followers: number;
}

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export function isTrustedGitHubAccount(input: TrustProfileInput, now = new Date()): boolean {
  if (!input.ghCreatedAt) return false;
  const created = input.ghCreatedAt instanceof Date ? input.ghCreatedAt : new Date(input.ghCreatedAt);
  if (Number.isNaN(created.getTime())) return false;
  const ageDays = (now.getTime() - created.getTime()) / DAY_MS;
  return ageDays >= 30 && (input.publicRepos >= 1 || input.followers >= 1);
}

export interface TrendingScoreInput {
  trustedVotesLast30d: number;
  createdAt: Date | string;
  lastCommitAt?: Date | string | null;
  stuckOnUpdatedAt?: Date | string | null;
}

/**
 * Hacker News-style gravity score:
 * score = (sum_votes_30d / (age_hours + 2)^1.5) * (1 + 0.2 * active)
 * where active = 1 if commit or stuck-on update occurred in the last 7 days.
 */
export function computeTrendingScore(input: TrendingScoreInput, now = new Date()): number {
  const created = input.createdAt instanceof Date ? input.createdAt : new Date(input.createdAt);
  const ageHours = Math.max(0, (now.getTime() - created.getTime()) / HOUR_MS);

  const sevenDaysAgo = now.getTime() - 7 * DAY_MS;
  const lastCommitMs = input.lastCommitAt ? new Date(input.lastCommitAt).getTime() : 0;
  const stuckUpdatedMs = input.stuckOnUpdatedAt ? new Date(input.stuckOnUpdatedAt).getTime() : 0;
  const active = lastCommitMs >= sevenDaysAgo || stuckUpdatedMs >= sevenDaysAgo ? 1 : 0;

  const base = input.trustedVotesLast30d / Math.pow(ageHours + 2, 1.5);
  return Number((base * (1 + 0.2 * active)).toFixed(4));
}

const BLOCKED_PITCH_WORDS = [
  'airdrop',
  'crypto giveaway',
  'free usdt',
  'presale',
  'token launch',
  'casino',
  'gambling',
  'whatsapp me',
  'telegram pump',
];

export function shouldHoldForModeration(params: {
  pitch: string;
  stuckOn: string;
  repoCreatedAt?: Date | string | null;
  hasReadme?: boolean;
}): { hold: boolean; reason?: string } {
  const combined = `${params.pitch}\n${params.stuckOn}`.toLowerCase();

  for (const word of BLOCKED_PITCH_WORDS) {
    if (combined.includes(word)) {
      return { hold: true, reason: `Contains blocked phrase "${word}"` };
    }
  }

  if (/https?:\/\//i.test(params.pitch)) {
    return { hold: true, reason: 'Pitch contains an external URL' };
  }

  if (params.repoCreatedAt) {
    const ageDays = (Date.now() - new Date(params.repoCreatedAt).getTime()) / DAY_MS;
    if (ageDays < 7) {
      return { hold: true, reason: 'Repository is under 7 days old' };
    }
  }

  if (params.hasReadme === false) {
    return { hold: true, reason: 'Repository appears to have no README' };
  }

  return { hold: false };
}

export function formatRelativeTime(dateInput: Date | string | null | undefined): string {
  if (!dateInput) return 'unknown';
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return 'unknown';

  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths}mo ago`;
  return `${Math.floor(diffMonths / 12)}y ago`;
}

export function formatShortDate(dateInput: string | null | undefined): string {
  if (!dateInput) return 'Rolling';
  const d = new Date(dateInput.length === 10 ? `${dateInput}T00:00:00Z` : dateInput);
  if (Number.isNaN(d.getTime())) return dateInput;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function normalizeXHandle(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let cleaned = raw.trim();
  if (!cleaned) return null;
  cleaned = cleaned
    .replace(/^https?:\/\/(www\.)?(twitter|x)\.com\//i, '')
    .replace(/^@+/, '')
    .split(/[/?#]/)[0]
    .trim();
  if (!/^[A-Za-z0-9_]{1,15}$/.test(cleaned)) return null;
  return cleaned;
}
