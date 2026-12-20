import type { CheckEvidenceRecord, PlanRevisionRecord, SessionHistoryRecord } from './history-store.mjs';

export function sessionIdOf(mainDir: string, topic: string): string | null;
export function ensureSessionId(mainDir: string, topic: string): string;

export function captureWorkingSpec(
  projectRoot: string,
  input: {
    home?: string;
    mainDir?: string;
    worktreeDir?: string;
    topic: string;
    sessionId?: string | null;
    origin?: string;
  },
): PlanRevisionRecord | null;

export function captureSessionStart(
  projectRoot: string,
  input: {
    home?: string;
    mainDir?: string;
    worktreeDir?: string;
    topic: string;
    cards?: number[] | string;
    stackedOnTopic?: string | null;
    origin?: string;
  },
): SessionHistoryRecord | null;

export function captureCheckEvidence(
  projectRoot: string,
  input: {
    home?: string;
    mainDir?: string;
    worktreeDir?: string;
    topic: string;
    kind: string;
    candidateTree?: string | null;
    candidateCommit?: string | null;
    reviewKey?: string | null;
    status: string;
    summary?: Record<string, unknown>;
    origin?: string;
  },
): CheckEvidenceRecord | null;
