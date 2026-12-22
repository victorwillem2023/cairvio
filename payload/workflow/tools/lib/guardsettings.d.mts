export type GuardState = { sensitive: unknown; naming: unknown };
export function guardRecordPath(root?: string): string;
export function guardState(read: (path: string) => string | null): GuardState;
export function guardRemovals(state: GuardState, baseState: GuardState | null, record: GuardState | null): string[];
export function guardRecord(text: string | null | undefined): GuardState | null;
export function guardSeed(state: GuardState, record: GuardState | null): string | null;
export function readGuardRecord(root?: string): string | null;
