export const OK_FILE: string;
export const CODE_KEYS: string[];
export function looserRules(before: Record<string, unknown>, after: Record<string, unknown>, keys: string[]): string[];
export function grownBaseline(before: Record<string, unknown>, after: Record<string, unknown>, o?: { exists?: (path: string) => boolean }): string[];
export function looserCommands(before: Record<string, string> | undefined, after: Record<string, string> | undefined, scriptsBefore: Record<string, string>, scriptsNow: Record<string, string>): string[];
export function looserSmoke(beforeText: string | null | undefined, afterText: string | null | undefined, path: string): string[];
export function fingerprint(line: string): string;
export function notAccepted(lines: string[], okText: string | null | undefined): string[];
export function acceptText(lines: string[], okText: string | null | undefined, day: string): string;
export function loosenedSince(o: {
  configFrom: (read: (path: string) => string | null) => Record<string, unknown>; ruleKeys: string[]; config: Record<string, unknown>;
  baselineFile: string; defaultBaseline?: string; show: (path: string) => string | null; readText: (path: string) => string | null;
  smokeFiles?: string[]; paths?: () => string[];
}): string[];
export function orphanedBaselineRules(baseline: Record<string, unknown> | null | undefined, config: Record<string, unknown> | null | undefined): string[];
