export interface DecisionGraphNode {
  decisionId: string;
  boardRepo: string | null;
  cardNumber: number | null;
  sessionId: string | null;
  statement: string;
  status: string;
  authority: string;
  reason: string | null;
  supersedesDecisionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DecisionGraphEdge {
  from: string;
  to: string;
  relation: string;
  reason: string | null;
}

export interface DecisionBeforeAfter {
  before: { decisionId: string; statement: string; status: string; cardNumber: number | null };
  after: { decisionId: string; statement: string; status: string; authority: string; cardNumber: number | null };
  reason: string | null;
  affectedAssumptions: { decisionId: string; statement: string; cardNumber: number | null; relation: string }[];
}

export interface DecisionGraphReport {
  schemaVersion: 1;
  found: boolean;
  mode: 'graph';
  nodes: DecisionGraphNode[];
  edges: DecisionGraphEdge[];
  beforeAfter: DecisionBeforeAfter[];
  counts: { total: number; approved: number; proposed: number; rejected: number; superseded: number };
  message?: string;
}

export function buildDecisionGraph(
  projectRoot: string,
  options?: { boardRepo?: string | null; cardNumber?: number | null; home?: string },
): DecisionGraphReport;

export function renderDecisionGraph(
  graph: DecisionGraphReport,
  options?: { details?: boolean },
): string;
