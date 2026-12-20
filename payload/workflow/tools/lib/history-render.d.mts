import type { CardHistoryReport, SessionHistoryReport } from './history-diff.mjs';

export function renderHistoryReport(
  report: CardHistoryReport | SessionHistoryReport,
  options?: { details?: boolean },
): string;
