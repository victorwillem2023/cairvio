export class HistoryIdentityError extends Error {}

export interface HistoryTarget {
  projectId: string | null;
  dbPath: string | null;
  projectDir: string | null;
  home: string;
  relProjectPath: string;
  commonDir: string;
  exists: boolean;
}

export function resolveHistoryTarget(
  projectRoot: string,
  options?: { home?: string; create?: boolean },
): HistoryTarget;
