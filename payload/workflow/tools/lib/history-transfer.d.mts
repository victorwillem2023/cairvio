export class HistoryTransferError extends Error {}

export interface ExportResult {
  exported: boolean;
  outFile: string;
  checksum: string;
  counts: {
    events: number;
    planRevisions: number;
    approvals: number;
    sessions: number;
    decisions: number;
    decisionLinks: number;
  };
}

export interface RestoreResult {
  restored: boolean;
  inFile: string;
  checksum: string;
  counts: Record<string, number>;
}

export function exportHistoryBundle(
  projectRoot: string,
  options: { home?: string; outFile: string },
): ExportResult;

export function restoreHistoryBundle(
  projectRoot: string,
  options: { home?: string; inFile: string; force?: boolean },
): RestoreResult;
