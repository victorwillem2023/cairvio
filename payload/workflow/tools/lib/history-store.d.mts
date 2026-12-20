export const HISTORY_SCHEMA_VERSION: 3;

export class HistorySchemaError extends Error {}
export class HistoryConflictError extends Error {}

export interface PlanRevisionRecord {
  revisionId: string;
  eventId: string;
  boardRepo: string | null;
  cardNumber: number | null;
  sessionId: string | null;
  parentRevisionId: string | null;
  kind: string;
  provenance: string;
  text: string;
  paths: string[];
  digest: string;
  upstreamCommentId: string | null;
  createdAt: string;
  seq: number;
}

export interface ApprovalRecord {
  approvalId: string;
  eventId: string;
  revisionId: string;
  digest: string;
  authority: string;
  origin: string;
  approvedAt: string;
  seq: number;
}

export interface HistoryEventRecord {
  seq: number;
  eventId: string;
  kind: string;
  origin: string;
  createdAt: string;
  sessionId: string | null;
  boardRepo: string | null;
  cardNumber: number | null;
  payload: Record<string, unknown>;
}

export interface CheckEvidenceRecord {
  evidenceId: string;
  eventId: string;
  sessionId: string;
  kind: string;
  planRevisionId: string | null;
  candidateTree: string | null;
  candidateCommit: string | null;
  reviewKey: string | null;
  status: string;
  summary: Record<string, unknown>;
  recordedAt: string;
  seq: number;
}

export interface DeliveryRecord {
  deliveryId: string;
  eventId: string;
  sessionId: string;
  status: string;
  candidateCommit: string | null;
  landedCommit: string | null;
  prUrl: string | null;
  note: string | null;
  recordedAt: string;
  seq: number;
}

export type DecisionStatus = 'proposed' | 'approved' | 'rejected' | 'superseded';
export type DecisionAuthority = 'agent_suggestion' | 'workflow_recorded' | 'imported_board_marker';

export interface DecisionRecord {
  decisionId: string;
  eventId: string;
  boardRepo: string | null;
  cardNumber: number | null;
  sessionId: string | null;
  planRevisionId: string | null;
  statement: string;
  status: DecisionStatus;
  authority: DecisionAuthority;
  reason: string | null;
  evidence: Record<string, unknown>;
  supersedesDecisionId: string | null;
  createdAt: string;
  updatedAt: string;
  seq: number;
}

export type DecisionLinkRelation = 'assumes' | 'depends_on' | 'related';

export interface DecisionLinkRecord {
  linkId: string;
  eventId: string;
  fromDecisionId: string;
  toDecisionId: string;
  relation: DecisionLinkRelation;
  reason: string | null;
  createdAt: string;
  seq: number;
}

export interface SessionCardBinding {
  boardRepo: string;
  cardNumber: number;
  pinnedRevisionId: string | null;
}

export interface SessionHistoryRecord {
  sessionId: string;
  topic: string;
  startCommit: string;
  stackedOnSessionId: string | null;
  stackedOnTopic: string | null;
  status: string;
  prUrl: string | null;
  candidateCommit: string | null;
  landedCommit: string | null;
  createdAt: string;
  updatedAt: string;
  cards: SessionCardBinding[];
  revisions: PlanRevisionRecord[];
  checks: CheckEvidenceRecord[];
  deliveries: DeliveryRecord[];
}

export interface CardHistoryRecord {
  revisions: PlanRevisionRecord[];
  approvals: ApprovalRecord[];
  sessions: SessionHistoryRecord[];
  events: HistoryEventRecord[];
}

export interface HistoryStore {
  exists: boolean;
  readonly: boolean;
  projectId: string | null;
  dbPath: string | null;
  recordPlanRevision(input: {
    eventId?: string;
    origin: string;
    boardRepo?: string | null;
    cardNumber?: number | null;
    sessionId?: string | null;
    parentRevisionId?: string | null;
    expectedHeadRevisionId?: string | null;
    allowFork?: boolean;
    kind?: string;
    provenance?: string;
    text: string;
    paths?: string[];
    upstreamCommentId?: string | null;
    createdAt?: string;
  }): PlanRevisionRecord;
  recordApproval(input: {
    eventId?: string;
    origin: string;
    revisionId: string;
    digest: string;
    authority?: string;
    approvedAt?: string;
  }): ApprovalRecord;
  bindSession(input: {
    eventId?: string;
    origin: string;
    sessionId: string;
    topic: string;
    startCommit: string;
    stackedOnSessionId?: string | null;
    stackedOnTopic?: string | null;
    cards?: SessionCardBinding[];
    createdAt?: string;
  }): SessionHistoryRecord | null;
  recordCheckEvidence(input: {
    eventId?: string;
    origin: string;
    sessionId: string;
    kind: string;
    planRevisionId?: string | null;
    candidateTree?: string | null;
    candidateCommit?: string | null;
    reviewKey?: string | null;
    status: string;
    summary?: Record<string, unknown>;
    recordedAt?: string;
  }): CheckEvidenceRecord;
  recordDelivery(input: {
    eventId?: string;
    origin: string;
    sessionId: string;
    status: string;
    candidateCommit?: string | null;
    landedCommit?: string | null;
    prUrl?: string | null;
    note?: string | null;
    recordedAt?: string;
  }): DeliveryRecord;
  recordCustomEvent(input: {
    eventId?: string;
    kind: string;
    origin: string;
    sessionId?: string | null;
    boardRepo?: string | null;
    cardNumber?: number | null;
    payload?: Record<string, unknown>;
    createdAt?: string;
  }): HistoryEventRecord;
  recordDecision(input: {
    eventId?: string;
    origin: string;
    boardRepo?: string | null;
    cardNumber?: number | null;
    sessionId?: string | null;
    planRevisionId?: string | null;
    statement: string;
    status?: DecisionStatus;
    authority?: DecisionAuthority;
    reason?: string | null;
    evidence?: Record<string, unknown>;
    supersedesDecisionId?: string | null;
    createdAt?: string;
  }): DecisionRecord;
  transitionDecision(input: {
    eventId?: string;
    origin: string;
    decisionId: string;
    status: DecisionStatus;
    authority: DecisionAuthority;
    reason?: string | null;
    evidence?: Record<string, unknown>;
    transitionedAt?: string;
  }): DecisionRecord;
  listDecisions(filter?: {
    boardRepo?: string | null;
    cardNumber?: number | null;
    sessionId?: string | null;
  }): DecisionRecord[];
  linkDecisions(input: {
    eventId?: string;
    origin: string;
    fromDecisionId: string;
    toDecisionId: string;
    relation?: DecisionLinkRelation;
    reason?: string | null;
    createdAt?: string;
  }): DecisionLinkRecord;
  listDecisionLinks(filter?: {
    fromDecisionId?: string | null;
    toDecisionId?: string | null;
    decisionId?: string | null;
  }): DecisionLinkRecord[];
  listSessions(filter?: { status?: string | null }): SessionHistoryRecord[];
  exportAllRecords(): Record<string, unknown[]>;
  importAllRecords(data: Record<string, unknown[]>, options?: { force?: boolean }): Record<string, number>;
  findRevisionByComment(boardRepo: string, cardNumber: number, upstreamCommentId: string): PlanRevisionRecord | null;
  getCardHistory(boardRepo: string, cardNumber: number): CardHistoryRecord;
  getSession(sessionId: string): SessionHistoryRecord | null;
  close(): void;
}

export function openHistoryStore(
  projectRoot: string,
  options?: { home?: string; readonly?: boolean; busyTimeoutMs?: number },
): HistoryStore;
