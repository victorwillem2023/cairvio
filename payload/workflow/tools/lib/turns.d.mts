export type Lane = 'screen' | 'work';
export interface Ticket { id: string; pid: number; lanes: Lane[]; what: string; folder: string; since: number; started?: number; child?: number; has?: Lane[]; shut?: true; quiet?: true; waitsForYou?: true }
export interface Waits { first: Ticket[]; person: boolean; since: number }
export interface Turn { id: string | null; free(): void; runs(child: number): void }
export interface TurnOptions { lanes: Lane[]; what: string; folder?: string; quiet?: boolean; waitMs: number; dir?: string; pollMs?: number; onWait?: (w: Waits) => void }
export const LANES: Lane[];
export function turnsDir(env?: NodeJS.ProcessEnv): string;
export function inLine(dir?: string): Ticket[];
export function personHere(dir?: string): boolean;
export function takeTurn(options: TurnOptions): Turn | null;
export function treeOf(top: number): number[];
export function letGo(id: string, dir?: string): void;
export function lineOf(t: Ticket, now?: number): string;
export function waitWords(w: Pick<Waits, 'first' | 'person'>): string;
export function inTurn<T>(options: TurnOptions, fn: () => T): T;
