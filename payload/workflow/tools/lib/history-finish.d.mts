import type { DeliveryRecord } from './history-store.mjs';

export class HistoryArchiveError extends Error {}

export interface ArchiveResult {
  tracked: boolean;
  archived: boolean;
  sessionId: string | null;
}

export function archivePreCleanup(
  projectRoot: string,
  input: {
    home?: string;
    mainDir?: string;
    worktreeDir?: string | null;
    topic: string;
    candidateCommit?: string | null;
    origin?: string;
  },
): ArchiveResult;

export function hasArchivedCandidate(
  projectRoot: string,
  input: { home?: string; mainDir?: string; topic: string; candidateCommit: string },
): boolean;

export function recordSessionDelivery(
  projectRoot: string,
  input: {
    home?: string;
    mainDir?: string;
    topic: string;
    status: 'pending' | 'pr_opened' | 'landed' | 'partial' | 'abandoned';
    candidateCommit?: string | null;
    landedCommit?: string | null;
    prUrl?: string | null;
    note?: string | null;
    verifyMainAdvanced?: boolean;
    origin?: string;
  },
): DeliveryRecord | null;

export function reconcileLandedSession(
  projectRoot: string,
  input: {
    home?: string;
    mainDir?: string;
    worktreeDir?: string | null;
    topic: string;
    candidateCommit?: string | null;
    landedCommit: string;
    partialNote?: string | null;
    prUrl?: string | null;
    origin?: string;
  },
): { archived: ArchiveResult; delivery: DeliveryRecord | null };
