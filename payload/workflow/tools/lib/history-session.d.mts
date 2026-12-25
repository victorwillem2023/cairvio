import type { CheckEvidenceRecord, HistoryStore, PlanRevisionRecord, SessionHistoryRecord } from './history-store.mjs';
import type { ProposalKind } from './history-decisions.mjs';

export interface SessionDecisionSummary {
  decisionId: string;
  boardRepo: string | null;
  cardNumber: number | null;
  sessionId: string | null;
  statement: string;
  status: string;
  authority: string;
  reason: string | null;
  supersedesDecisionId: string | null;
  planRevisionId: string | null;
  kind: ProposalKind;
  location: string | null;
  reportedBy: string | null;
  updatedAt: string;
}

export interface SessionPlanSummary {
  revisionId: string;
  digest: string;
  kind: string;
  provenance: string;
  paths: string[];
  text: string;
  approvals: { authority: string; approvedAt: string }[];
  isApproved: boolean;
  createdAt: string;
}

export interface SessionCardView {
  boardRepo: string;
  cardNumber: number;
  pinnedRevision: SessionPlanSummary | null;
  activeRevision: SessionPlanSummary | null;
  latestBoardPlan: (SessionPlanSummary & { isNewerThanPinned: boolean; isNewerThanActive: boolean; needsReconciliation: boolean }) | null;
  latestApprovedBoardPlan: SessionPlanSummary | null;
  effectiveDecisions: SessionDecisionSummary[];
  pendingProposals: SessionDecisionSummary[];
  pendingAmendments: SessionPlanSummary[];
  staleAssumptions: Array<{
    fromDecisionId: string;
    fromStatement: string;
    relation: string;
    targetDecisionId: string;
    targetStatement: string;
    targetStatus: string;
    supersededByDecisionId: string | null;
    supersededByStatement: string | null;
    reason: string | null;
  }>;
}

export interface SessionView {
  sessionId: string;
  topic: string;
  status: string;
  cardViews: SessionCardView[];
  sessionLevel: {
    pendingAmendments: SessionPlanSummary[];
    pendingProposals: SessionDecisionSummary[];
    decisions: SessionDecisionSummary[];
  };
}

export function sessionIdOf(mainDir: string, topic: string, read?: (cwd: string, ...args: string[]) => string): string | null;
export function ensureSessionId(mainDir: string, topic: string, read?: (cwd: string, ...args: string[]) => string): string;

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
    topic?: string;
    sessionId?: string | null;
    eventId?: string;
    planRevisionId?: string | null;
    kind: string;
    candidateTree?: string | null;
    candidateCommit?: string | null;
    reviewKey?: string | null;
    status: string;
    summary?: Record<string, unknown>;
    origin?: string;
  },
): CheckEvidenceRecord | null;

export function findTrackedSessionForBranch(
  projectRoot: string,
  input?: { home?: string; topic?: string | null; prUrl?: string | null },
): {
  status: 'none' | 'matched' | 'ambiguous';
  session: SessionHistoryRecord | null;
  sessions: SessionHistoryRecord[];
};

export function buildSessionCardViews(store: HistoryStore, session: SessionHistoryRecord): SessionView;
export function readSessionView(projectRoot: string, input: { sessionId: string; home?: string }): SessionView | null;
export function adoptBoardPlanRevision(
  projectRoot: string,
  input: {
    home?: string;
    sessionId: string;
    boardRepo: string;
    cardNumber: number;
    expectedRevisionId: string;
    origin?: string;
  },
): {
  sessionId: string;
  boardRepo: string;
  cardNumber: number;
  previousRevisionId: string | null;
  adoptedRevisionId: string;
  adoptedDigest: string;
};
