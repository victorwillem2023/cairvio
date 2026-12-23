export type Use = 'cairvio' | 'github';
export interface BoardUse { use: Use; repo: string | null; github: string | null; unsure?: true }
export const USES: Use[];
export function gitPlaces(project: string): { top: string; common: string } | null;
export function chosenBoard(project: string): { use: Use; name: string | null } | null;
export function chooseBoard(project: string, use: Use, name?: string | null): void;
export function boardFor(doc: unknown, project: string, known?: string | null): BoardUse;
export function boardAt(dir: string, known?: string | null): BoardUse | null;
