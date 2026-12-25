export function prefixClaims(text: string): { prefix: string; line: number }[];
export function overlapLines(claims: { file: string; prefix: string; line: number }[], folders: string[], roots: string[], exact?: Record<string, Record<string, unknown>>): string[];
export function mainScreenShown(see?: string): string;
export const PROTOTYPE_WALKS: number;
export const WALK_SECONDS: number;
export function criticalToWalk(names: string[], phase: string): { run: string[]; later: string[] };
export function walkAdvice(later: string[], took: ([string, [string, number][]] | [string, [string, number][], number])[]): string[];
export function walkKey(head: string, diff: string, walkText: string): string;
