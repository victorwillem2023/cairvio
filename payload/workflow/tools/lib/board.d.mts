/** `types`: the type labels (ui, feature, bug, refactor, workflow, spike); when set, a card needs exactly one. */
/** `labels`: the area, effort and feasibility labels /idea may use; `--init` makes them and `--check` reports the ones the repo lacks. */
export interface Board { owner: string; repo: string; project: number; field?: string; columns: string[]; types?: string[]; labelColor?: string; labels?: { areas?: string[]; value?: string[]; effort?: string[]; feasibility?: string[]; milestone?: string[] } }
export interface GhResult { status: number | null; stdout: string; stderr: string; error?: Error & { code?: string } }
export type GhRunner = (args: string[], input?: string) => GhResult;
export interface Card { number: number; title: string; body: string; state: string; url: string; labels: string[]; column: string | null }
/** Board and label facts read once and reused across calls. */
export interface BoardCache { field?: unknown; projectId?: string; labels?: Set<string>; itemIds?: Map<number, string> }
export function boardCache(): BoardCache;
export interface PartialPlanSave { number: number; approvedOn: string | null; commentUrl: string | null; commentId: string | null; touchesRequested: string[]; touchesWritten: string[] }
/** `card` is set when createCard made the issue but could not put it on the board or in its column; `partialSave` is set when savePlan posted the comment but touchCard failed. */
export class BoardError extends Error { card?: { number: number; url: string }; partialSave?: PartialPlanSave }
export function createCard(board: Board, run: GhRunner, card: { title: string; body?: string; labels?: string[]; column: string }, cache?: BoardCache): { number: number; url: string; itemId: string };
export function adoptCard(board: Board, run: GhRunner, number: number, card: { labels?: string[]; column: string }, cache?: BoardCache): { number: number; itemId: string };
export function moveCard(board: Board, run: GhRunner, number: number, column: string, cache?: BoardCache): void;
export function commentCard(board: Board, run: GhRunner, number: number, text: string): { url: string | null; commentId: string | null };
/** Moves card #number to the Blocked column and comments "Blocked: <reason>"; an empty reason is refused before any call. */
export function blockCard(board: Board, run: GhRunner, number: number, reason: string, cache?: BoardCache): void;
export function readCard(board: Board, run: GhRunner, number: number): Card;
export function unlabelCard(board: Board, run: Run, number: number, label: string): void;
export function writeBody(board: Board, run: GhRunner, number: number, body: string): void;
export function rateCard(board: Board, run: GhRunner, number: number, group: string, word: string): string;
export function searchCards(board: Board, run: GhRunner, words: string): { number: number; title: string; state: string; column: string | null }[];
/** `unknownLabels`: labels the config names (types and `labels`) that the repo does not have. */
export function checkBoard(board: Board, run: GhRunner, cache?: BoardCache): { columns: string[]; missing: string[]; untyped: { number: number; title: string }[]; unknownLabels: string[] };
export function labelGroups(board: Board): { types: string[]; areas: string[]; value: string[]; effort: string[]; feasibility: string[]; milestone: string[] };
/** Makes what the config describes and the board lacks: labels, the project itself (when `project` is not a number), the columns. */
export function initBoard(board: Board, run: GhRunner, cache?: BoardCache, opts?: { title?: string }): { project: number; created: boolean; labelsMade: string[]; columnsAdded: string[] };
export function listCards(board: Board, run: GhRunner, o?: { wholeText?: boolean }): { number: number; title: string; state: string; labels: string[]; column: string | null; body?: string }[];
export function rawCards(board: Board, run: GhRunner, o?: { state?: 'all' | 'open' | 'closed' }): { number: number; state: string; body: string }[];
export function removeFromBoard(board: Board, run: GhRunner, number: number, cache?: BoardCache): void;
export function repoProjects(run: GhRunner, repo: string): { number: number; title: string; owner: string }[];
export function touchCard(board: Board, run: GhRunner, number: number, paths: string[]): string[];
export const PLAN_MARK: string;
export function savePlan(board: Board, run: GhRunner, number: number, plan: { text: string; touches?: string[]; approvedOn?: string | null; skipComment?: boolean; existingCommentUrl?: string | null; existingCommentId?: string | null }): { number: number; approvedOn: string | null; touches: string[]; commentUrl?: string; commentId?: string };
export function latestPlan(input: unknown): ReturnType<typeof readPlan>;
export function readPlan(board: Board, run: GhRunner, number: number): { body: string; approvedOn: string | null; createdAt: string | null; commentId: string | null } | null;
export function missingLabels(board: unknown, number: number, labels: string[]): string[];
