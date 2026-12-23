import type { Board, GhRunner } from './board.mjs';
import type { Rows } from './board-own.mjs';
export interface Counts { cards: number; open: number; comments: number; columns: [string, number][] }
export function fromGithub(board: Board, run: GhRunner): Rows;
export function differences(there: Rows, here: Rows): { number: number; what: string[] }[];
export function counts(rows: Pick<Rows, 'cards' | 'comments'>): Counts;
export function copyFromGithub(board: Board, run: GhRunner): { there: Rows; different: { number: number; what: string[] }[] };
export function exportBoard(board: Partial<Board>, outFile: string, o?: { inUse?: boolean }): Counts & { file: string };
export function restoreBoard(board: Partial<Board>, inFile: string, o?: { force?: boolean; using?: boolean }): Counts & { inUse: boolean };
