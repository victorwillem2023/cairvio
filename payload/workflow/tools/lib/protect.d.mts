export const RULE_NAME: string;
export function isSafeBranchName(name: unknown): boolean;
export function ruleset(flow?: string, team?: boolean, gate?: boolean): { name: string; target: string; enforcement: string; conditions: unknown; rules: { type: string }[] };
export function githubRepoFromUrl(url: string | null | undefined): string | null;
export function repoName(board?: { github?: string; owner?: string; repo?: string } | null, remoteUrl?: string | null): string | null;
export function verdict(status: number | null, out: string, branch?: string): { ok: boolean; line: string };
export function isCairvioHook(content: string | null | undefined): boolean;
export function hookGuardsBranch(content: string | null | undefined, main?: string): boolean;
export function hookText(flow?: string, main?: string): string;
export function protectStatus(o: { branch?: string; flow?: string; local?: 'on' | 'off' | 'other'; remote?: 'on' | 'off' | 'unavailable' | 'no-remote'; host?: 'github' | 'gitlab' | 'other'; localDetail?: string; remoteDetail?: string }): {
  branch: string;
  local: 'on' | 'off' | 'other';
  remote: 'on' | 'off' | 'unavailable' | 'no-remote';
  flow: 'direct' | 'pr';
  host: 'github' | 'gitlab' | 'other';
  summary: string;
  detail: string;
  localDetail: string;
  remoteDetail: string;
};
export function needsApproval(config: { project?: { audience?: unknown }; session?: { approval?: unknown } } | null | undefined): boolean;
export function watchesPulls(text: string): boolean;
export function checksOf(git: (...args: string[]) => string, commit: string): { any: boolean; gate: boolean };
export interface PullReview { author?: { login?: string } | null; authorAssociation?: string; state?: string; body?: string; commit?: { oid?: string } | null }
export function reviewsOf(pull: { reviewDecision?: string | null; reviews?: PullReview[]; headRefOid?: string }): { asks: string[]; approved: string[]; asked: boolean; ok: boolean };
