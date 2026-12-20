import type { DecisionRecord, HistoryStore } from './history-store.mjs';

export interface ExtractedDecision {
  statement: string;
  reason: string | null;
  hintStatus: 'approved' | 'rejected' | 'proposed';
}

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
