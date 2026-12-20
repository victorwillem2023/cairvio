export const PLAN_CANONICAL_VERSION: 1;
export const MAX_PLAN_BYTES: number;

export class HistoryPathError extends Error {}
export class HistorySecretError extends Error {
  kind: string;
}

export interface CanonicalPlan {
  schemaVersion: number;
  text: string;
  paths: string[];
  digest: string;
}

export function normalizeDeclaredPaths(paths?: string[]): string[];
export function assertSafePlanText(text: string): void;
export function canonicalizePlan(input: { text: string; paths?: string[] }): CanonicalPlan;
