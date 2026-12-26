export interface TeamDecision { about: string; chose: string; was?: string; at: string; by: string }
export const SHARED: string;
export const DECIDED: string;
export function isShared(dir: string): boolean;
export function sharedIn(...dirs: string[]): TeamDecision[];
export function withTeam<T extends { about: string; chose: string; at: number | string; state?: string }>(own: T[], team: TeamDecision[], asOwn: (d: TeamDecision) => T): T[];
