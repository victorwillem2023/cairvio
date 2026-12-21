import type { SessionCardView, SessionDecisionSummary, SessionPlanSummary } from './history-session.mjs';

export interface TextDelta {
  added: string[];
  removed: string[];
}

export interface PathDelta {
  added: string[];
  removed: string[];
}

export interface ScopeComparison {
  status: 'compared' | 'unknown';
  advisory: true;
  changedCount: number | null;
  outsideOriginal: string[];
  coveredByAmendment: string[];
  unexplained: string[];
  untouchedPlanned: string[];
  diffSource?: string;
}

export interface DecisionSummary {
  decisionId: string;
  boardRepo?: string | null;
  cardNumber?: number | null;
  statement: string;
  status: string;
  authority: string;
  reason: string | null;
  supersedesDecisionId: string | null;
  planRevisionId: string | null;
  kind?: 'departure' | 'idea';
  location?: string | null;
  reportedBy?: string | null;
  updatedAt: string;
}

export interface StaleAssumptionSummary {
  fromDecisionId: string;
  fromStatement: string;
  relation: 'assumes' | 'depends_on';
  targetDecisionId: string;
  targetStatement: string;
  targetStatus: string;
  supersededByDecisionId: string | null;
  supersededByStatement: string | null;
  reason: string | null;
}

export interface ConcurrentOverlapSummary {
  advisory: true;
  note: string;
  sessionId: string;
  topic: string;
  cards: number[];
  sharedPaths: string[];
}

export interface DecisionSummaryItem {
  source: 'reviewer' | 'builder';
  raisedBy: 'reviewer' | 'builder' | 'builder+reviewer';
  cardNumber: number | null;
  ref: string | null;
  assessment: 'contradicted' | 'new_choice';
  decisionId: string | null;
  proposalId: string | null;
  originalStatement: string | null;
  effect: string;
  reason?: string | null;
  location: string | null;
  unavailableReason: string | null;
  builderReported: boolean;
  linkedProposalId: string | null;
  affectedAssumptions: string[];
}

export interface SessionDecisionSummaryBlock {
  needsOwnerDecision: boolean;
  items: DecisionSummaryItem[];
  supportedCount: number;
  unclearCount?: number;
  incompleteEvidence?: boolean;
  optionalIdeaCount: number;
  privateAmendmentCount: number;
  unavailableLocalDecisions: number;
  reviewStatus: 'none' | 'skipped' | 'reviewed' | 'stale' | 'unknown';
  gaps: string[];
}

export interface SessionHistoryReport {
  schemaVersion: 1;
  found: boolean;
  mode: 'session';
  sessionId: string;
  message?: string;
  topic?: string;
  cards?: { boardRepo: string; cardNumber: number; pinnedRevisionId: string | null }[];
  cardViews?: SessionCardView[];
  sessionLevel?: {
    pendingAmendments: SessionPlanSummary[];
    pendingProposals: SessionDecisionSummary[];
    decisions: SessionDecisionSummary[];
  };
  decisionSummary?: SessionDecisionSummaryBlock;
  stackedOn?: { topic: string; sessionId: string | null } | null;
  originalPlan?: {
    revisionId: string;
    kind: string;
    provenance: string;
    paths: string[];
    digest: string;
    approvals: { authority: string; approvedAt: string }[];
    text: string;
  } | null;
  pendingAmendments?: {
    version: string;
    revisionId: string;
    kind: string;
    provenance: string;
    textDelta: TextDelta;
    pathDelta: PathDelta;
    createdAt: string;
  }[];
  concurrentPlans?: {
    revisionId: string;
    kind: string;
    provenance: string;
    approved: boolean;
    createdAt: string;
  }[];
  decisions?: DecisionSummary[];
  staleAssumptions?: StaleAssumptionSummary[];
  concurrentOverlaps?: ConcurrentOverlapSummary[];
  scope?: ScopeComparison;
  checks?: {
    status: 'none' | 'current' | 'stale' | 'unknown';
    gate: { status: string; candidateTree: string | null; recordedAt: string } | null;
    review: { status: string; candidateTree: string | null; reviewKey: string | null; recordedAt: string } | null;
  };
  delivery?: {
    status: string;
    candidateCommit: string | null;
    landedCommit: string | null;
    prUrl: string | null;
    note: string | null;
  };
}

export interface CardHistoryReport {
  schemaVersion: 1;
  found: boolean;
  mode: 'card';
  boardRepo: string | null;
  cardNumber: number;
  message?: string;
  revisions: {
    revisionId: string;
    kind: string;
    provenance: string;
    paths: string[];
    digest: string;
    text: string;
    approvals: { authority: string; approvedAt: string }[];
    createdAt: string;
  }[];
  decisions?: DecisionSummary[];
  staleAssumptions?: StaleAssumptionSummary[];
  sessions: SessionHistoryReport[];
}

export function diffPlanText(baseText: string, nextText: string): TextDelta;
export function diffDeclaredPaths(basePaths?: string[], nextPaths?: string[]): PathDelta;
export function compareScope(input: {
  originalPaths?: string[];
  amendmentPaths?: string[];
  changedFiles?: string[] | null;
}): ScopeComparison;
export function buildSessionReport(
  projectRoot: string,
  input: { sessionId: string; home?: string },
): SessionHistoryReport;
export function buildCardReport(
  projectRoot: string,
  input: { boardRepo?: string | null; cardNumber: number; home?: string },
): CardHistoryReport;
