export type Lane = 'screen' | 'work';
export interface Ticket { id: string; pid: number; lanes: Lane[]; what: string; folder: string; since: number; started?: number; beats?: boolean; child?: number; quiet?: true; waitsForYou?: true }
export interface Waits { first: Ticket[]; person: boolean; since: number }
export interface Turn { id: string | null; free(): void; beat(): void; runs(child: number): void }
export interface TurnOptions { lanes: Lane[]; what: string; folder?: string; quiet?: boolean; beats?: boolean; waitMs: number; dir?: string; pollMs?: number; onWait?: (w: Waits) => void }
export const LANES: Lane[];
export function turnsDir(env?: NodeJS.ProcessEnv): string;
export function inLine(dir?: string): Ticket[];
export function personHere(dir?: string): boolean;
export function takeTurn(options: TurnOptions): Turn | null;
export function letGo(id: string, dir?: string): void;
export function lineOf(t: Ticket, now?: number): string;
export function waitWords(w: Pick<Waits, 'first' | 'person'>): string;
export function inTurn<T>(options: TurnOptions, fn: () => T): T;
