import type { ApprovalRecord, PlanRevisionRecord } from './history-store.mjs';

export interface PendingPartialSave {
  commentId: string | null;
  commentUrl: string | null;
  revisionId: string | null;
}

export function findPendingPartialSave(
  projectRoot: string,
  input: { boardRepo: string; cardNumber: number; text: string; touches?: string[]; approvedOn?: string | null; home?: string },
): PendingPartialSave | null;

export function captureBoardPlanSave(
  projectRoot: string,
  input: {
    home?: string;
    boardRepo: string;
    cardNumber: number;
    text: string;
    touches?: string[];
    approvedOn?: string | null;
    commentId?: string | null;
    commentUrl?: string | null;
    partialTouchesError?: string | null;
    origin?: string;
  },
): { revision: PlanRevisionRecord; approval: ApprovalRecord | null; partial: boolean };

export function recordLocalAmendment(
  projectRoot: string,
  input: {
    home?: string;
    sessionId: string;
    boardRepo?: string | null;
    cardNumber?: number | null;
    text: string;
    paths?: string[];
    parentRevisionId?: string | null;
    expectedHeadRevisionId?: string | null;
    allowFork?: boolean;
    origin?: string;
  },
): PlanRevisionRecord;

export function captureImportedBoardPlan(
  projectRoot: string,
  input: {
    home?: string;
    boardRepo: string;
    cardNumber: number;
    plan: { body: string; approvedOn?: string | null; createdAt?: string | null; commentId?: string | null };
    touches?: string[];
    origin?: string;
  },
): { revision: PlanRevisionRecord; approval: ApprovalRecord | null } | null;
