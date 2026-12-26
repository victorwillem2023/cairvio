export interface SaveScopeWork { topic: string; tree: string }
export interface SaveScope { project: string; work: SaveScopeWork[] }

export const SAVE_MARK: string;
export function projectMark(dir: string): string | null;
export function branchOfSync(dir: string): string;
export function treeOfSync(dir: string): string | null;
export function formatSaveScope(scope: SaveScope | null | undefined): string;
export function stripSaveScope(text: string): string;
export function splitSaveScope(prompt: unknown): { text: string; scope: SaveScope | null; malformed: boolean };
export function verifySaveScope(command: string, scope: SaveScope, ctx?: { cwd?: string; real?: (path: string) => string }): string | null;
