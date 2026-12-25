export const RULE_NAME: string;
export function ruleset(flow?: string, team?: boolean, gate?: boolean): { name: string; target: string; enforcement: string; conditions: unknown; rules: { type: string }[] };
export function repoName(board: { owner?: string; repo: string }): string;
export function verdict(status: number | null, out: string): { ok: boolean; line: string };
export function hookText(flow?: string, main?: string): string;
export function needsApproval(config: { project?: { audience?: unknown }; session?: { approval?: unknown } } | null | undefined): boolean;
export function watchesPulls(text: string): boolean;
export function checksOf(git: (...args: string[]) => string, commit: string): { any: boolean; gate: boolean };
export interface PullReview { author?: { login?: string } | null; authorAssociation?: string; state?: string; body?: string; commit?: { oid?: string } | null }
export function reviewsOf(pull: { reviewDecision?: string | null; reviews?: PullReview[]; headRefOid?: string }): { asks: string[]; approved: string[]; asked: boolean; ok: boolean };
