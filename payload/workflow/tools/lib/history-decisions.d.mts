import type { DecisionRecord, HistoryStore } from './history-store.mjs';

export interface ExtractedDecision {
  statement: string;
  reason: string | null;
  hintStatus: 'approved' | 'rejected' | 'proposed';
}

export type ProposalKind = 'departure' | 'idea';

export interface BuilderProposalItem {
  statement: string;
  reason: string | null;
  supersedesDecisionId: string | null;
  location: string | null;
  kind: ProposalKind;
}

export interface BuilderProposalParseResult {
  status: 'absent' | 'none' | 'present' | 'malformed';
  proposals: BuilderProposalItem[];
  error?: string;
}

export function validateEvidenceLocation(location?: string | null): string | null;

export function extractDecisionsFromText(text: string): ExtractedDecision[];

export function captureDecisionsFromPlan(
  store: HistoryStore,
  input: {
    origin: string;
    boardRepo?: string | null;
    cardNumber?: number | null;
    sessionId?: string | null;
    planRevisionId: string;
    text: string;
    approved?: boolean;
    imported?: boolean;
    paths?: string[];
  },
): DecisionRecord[];

export function proposeDecision(
  projectRoot: string,
  input: {
    home?: string;
    mainDir?: string;
    worktreeDir?: string;
    boardRepo: string;
    cardNumber: number;
    sessionId?: string | null;
    statement: string;
    reason?: string | null;
    supersedesDecisionId?: string | null;
    location?: string | null;
    files?: string[];
    kind?: ProposalKind;
    reportedBy?: string;
    origin?: string;
  },
): { decision: DecisionRecord; deduplicated: boolean };

export function resolveDecision(
  projectRoot: string,
  input: {
    home?: string;
    boardRepo: string;
    cardNumber: number;
    decisionId: string;
    status: 'approved' | 'rejected';
    reason?: string | null;
    sessionId?: string | null;
    origin?: string;
  },
): { decision: DecisionRecord };

export function parseBuilderProposalResponse(raw: unknown): BuilderProposalParseResult;
