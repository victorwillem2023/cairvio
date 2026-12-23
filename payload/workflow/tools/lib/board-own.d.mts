import type { Board, CardComment } from './board.mjs';
type Own = Partial<Board>;
export interface CardRow { number: number; title: string; body: string; state: string; column_name: string | null; labels: string; author: string | null; source_url: string | null; created_at: string; updated_at: string; closed_at: string | null }
export interface CommentRow { id: string; card: number; body: string; author: string | null; source_url: string | null; created_at: string }
export interface Rows { cards: CardRow[]; comments: CommentRow[]; last: number }
export function ownBoardFile(project: string, o?: { home?: string; create?: boolean }): { file: string | null; folder: string | null };
export function hasOwnBoard(project: string, o?: { home?: string }): boolean;
export function readComments(board: Own, n: number): CardComment[];
export function allRows(board: Own): Rows & { changed: boolean; copied: string | null };
export function putRows(board: Own, rows: Rows, o?: { copied?: string | null; changed?: boolean; force?: boolean }): void;
export function knownElsewhere(board: Own, ref: string): { state: string; closedAt: string | null; readAt: number } | null;
export function keepElsewhere(board: Own, found: { ref: string; state: string; closedAt?: string | null; readAt?: number }[]): void;
